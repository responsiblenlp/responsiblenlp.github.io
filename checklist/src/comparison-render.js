import { diffParagraphs } from './word-diff.js'
import { findMovedPassages } from './moved-passages.js'
export { referenceKey } from './moved-passages.js'

const cleanText = text => text.replace(/\s+/gu, ' ').trim()
const node = (tag, className, text) => {
	const element = document.createElement(tag)
	if (className) element.className = className
	if (text !== undefined) element.textContent = text
	return element
}

export function fragment(html) {
	const template = document.createElement('template')
	template.innerHTML = html
	return template.content
}

export function paragraphs(html) {
	const result = []
	let inline = node('div')
	function describe(element, extra = {}) {
		return { text: cleanText(element.textContent), html: element.innerHTML, nestedLists: !!element.querySelector('ul, ol'), ...extra }
	}
	function flush() {
		if (cleanText(inline.textContent)) result.push(describe(inline))
		inline = node('div')
	}
	for (const child of [...fragment(html).childNodes]) {
		if (child.nodeType === Node.ELEMENT_NODE && child.matches('ul, ol')) {
			flush()
			let number = Number(child.getAttribute('start')) || 1
			for (const item of child.children) {
				number = Number(item.getAttribute('value')) || number
				result.push(describe(item, { list: child.localName, number: number++ }))
			}
		} else if (child.nodeType === Node.ELEMENT_NODE && child.matches('p, div')) {
			flush()
			result.push(describe(child))
		} else inline.append(child)
	}
	flush()
	return result.filter(block => block.text)
}

function textNodes(root) {
	const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
	const texts = []
	while (walker.nextNode()) texts.push(walker.currentNode)
	return texts
}

function richContent(source) {
	if (source.richContent) return source.richContent
	const content = source.html === undefined ? document.createDocumentFragment() : fragment(source.html)
	if (source.html === undefined) content.append(document.createTextNode(source.text))
	// The published checklist includes bare URLs as well as HTML links.
	for (const text of textNodes(content)) {
		if (text.parentElement?.closest('a')) continue
		const matches = [...text.textContent.matchAll(/https?:\/\/[^\s<>"']+/gu)]
		if (!matches.length) continue
		const linked = document.createDocumentFragment()
		let offset = 0
		for (const match of matches) {
			const url = match[0].replace(/[.,;:!?)\]]+$/u, '')
			linked.append(document.createTextNode(text.textContent.slice(offset, match.index)))
			const link = node('a', '', url)
			link.href = url
			link.target = '_blank'
			link.rel = 'noopener noreferrer'
			linked.append(link)
			offset = match.index + url.length
		}
		linked.append(document.createTextNode(text.textContent.slice(offset)))
		text.replaceWith(linked)
	}
	// Give DOM text and word-diff offsets the same whitespace normalization.
	let started = false
	let space = false
	let lastText
	for (const text of textNodes(content)) {
		let normalized = ''
		for (const character of text.textContent) {
			if (/\s/u.test(character)) {
				if (started && !space) normalized += ' '
				space = true
			} else {
				normalized += character
				started = true
				space = false
			}
		}
		text.textContent = normalized
		if (normalized) lastText = text
	}
	if (lastText) lastText.textContent = lastText.textContent.trimEnd()
	source.richContent = content
	return content
}

function sliceContent(source, start, end, side) {
	const output = document.createDocumentFragment()
	let offset = 0
	function copy(original) {
		if (original.nodeType === Node.TEXT_NODE) {
			const text = original.textContent.slice(Math.max(0, start - offset), Math.max(0, end - offset))
			offset += original.textContent.length
			return text ? document.createTextNode(text) : null
		}
		if (original.nodeType !== Node.ELEMENT_NODE) return null
		const clone = original.cloneNode(false)
		clone.removeAttribute('id')
		if (clone.matches('a')) clone.dataset.sourceSide = side
		for (const child of original.childNodes) {
			const copied = copy(child)
			if (copied) clone.append(copied)
		}
		return clone.hasChildNodes() ? clone : null
	}
	for (const child of richContent(source).childNodes) {
		const copied = copy(child)
		if (copied) output.append(copied)
	}
	return output
}

function markText(content, type) {
	for (const text of textNodes(content)) {
		if (!text.textContent.trim()) continue
		const mark = node(type === 'added' ? 'ins' : 'del')
		text.replaceWith(mark)
		mark.append(text)
	}
	return content
}

function changedRuns(target, tag) {
	const runs = []
	let current
	for (const text of textNodes(target)) {
		// A later question may link back to this one. Keep existing markers and
		// their passages out of the next match so links cannot become nested.
		if (text.parentElement.closest('.retained-passage, .retained-marker')) {
			current = null
			continue
		}
		const block = text.parentElement.closest('.comparison-paragraph, h2, h3, p, li')
		const changed = text.parentElement.closest('ins, del')?.localName === tag
		if (block !== current?.block || (!changed && text.textContent.trim())) current = null
		if (!changed && !current) continue
		if (!current) {
			current = { block, text: '', pieces: [], references: [] }
			runs.push(current)
		}
		const start = current.text.length
		current.text += text.textContent
		current.pieces.push({ text, start, end: current.text.length })
		const link = text.parentElement.closest('a[href]')
		if (link) {
			const previous = current.references.at(-1)
			if (previous?.link === link && previous.end === start) previous.end = current.text.length
			else current.references.push({ link, href: link.getAttribute('href'), start, end: current.text.length })
		}
	}
	return runs
}

let passageNumber = 0
export function connectMovedPassages(target, originalTarget = target) {
	const runs = { original: changedRuns(originalTarget, 'del'), updated: changedRuns(target, 'ins') }
	const edits = new Map()
	for (const group of findMovedPassages(runs.original, runs.updated)) {
		const number = ++passageNumber
		for (const side of ['original', 'updated']) {
			const opposite = side === 'original' ? 'updated' : 'original'
			for (const [index, range] of group[side].entries()) {
				const run = runs[side][range.index]
				const pieces = run.pieces.filter(piece => piece.start < range.end && range.start < piece.end)
				const title = `Moved passage ${number}: jump to the ${opposite} occurrence`
				for (const [part, piece] of pieces.entries()) {
					if (!edits.has(piece.text)) edits.set(piece.text, [])
					edits.get(piece.text).push({
						start: Math.max(0, range.start - piece.start), end: Math.min(piece.text.length, range.end - piece.start),
						number, side, title, label: `${title} of “${cleanText(run.text.slice(range.start, range.end))}”`,
						id: part === 0 ? `retained-passage-${number}-${side}-${index}` : null,
						href: `#retained-passage-${number}-${opposite}-0`, last: part === pieces.length - 1,
					})
				}
			}
		}
	}
	for (const [text, changes] of edits) {
		const content = document.createDocumentFragment()
		const external = text.parentElement.closest('a')
		let offset = 0
		for (const edit of changes.sort((a, b) => a.start - b.start)) {
			content.append(document.createTextNode(text.textContent.slice(offset, edit.start)))
			const retained = node('span', 'retained-passage')
			retained.dataset.passage = edit.number
			retained.dataset.side = edit.side
			if (edit.id) {
				retained.id = edit.id
				retained.tabIndex = -1
			}
			const wording = text.textContent.slice(edit.start, edit.end)
			if (external) retained.textContent = wording
			else {
				const link = node('a', 'retained-text-link', wording)
				link.href = edit.href
				link.title = edit.title
				// One keyboard stop per occurrence, on the numbered marker.
				link.tabIndex = -1
				retained.append(link)
			}
			content.append(retained)
			if (edit.last) {
				const jump = node('a', 'retained-marker', `↔ ${edit.number}`)
				jump.href = edit.href
				jump.dataset.side = edit.side
				jump.title = edit.title
				jump.setAttribute('aria-label', edit.label)
				// Keep real source links clickable, with no nested anchors.
				if (external) external.after(jump)
				else content.append(jump)
			}
			offset = edit.end
		}
		content.append(document.createTextNode(text.textContent.slice(offset)))
		text.replaceWith(content)
	}
}

export function appendTracked(target, before, after, tag = 'div', connectPassages = true) {
	for (const change of diffParagraphs(before.map(block => block.text), after.map(block => block.text))) {
		const source = after[change.afterIndex] ?? before[change.beforeIndex]
		const block = node(source.list ? 'li' : tag, tag === 'div' ? 'comparison-paragraph' : '')
		block.dataset.change = change.type
		if (source.list === 'ol') block.value = source.number
		if (change.type === 'modified') {
			if (before[change.beforeIndex].nestedLists || after[change.afterIndex].nestedLists) {
				appendTracked(block, paragraphs(before[change.beforeIndex].html), paragraphs(after[change.afterIndex].html), 'div', false)
			} else {
				for (const part of change.parts) {
					const removed = part.type === 'removed'
					const sourceBlock = removed ? before[change.beforeIndex] : after[change.afterIndex]
					const content = sliceContent(sourceBlock, removed ? part.beforeStart : part.afterStart, removed ? part.beforeEnd : part.afterEnd, removed ? 'original' : 'updated')
					if (part.prefix) block.append(document.createTextNode(part.prefix))
					else if (/[\p{L}\p{N}]$/u.test(block.textContent) && /^[\p{L}\p{N}]/u.test(content.textContent)) {
						// A deletion before the first updated word has no leading space
						// in either source. Keep the two displayed versions readable.
						block.append(document.createTextNode(' '))
					}
					block.append(part.type === 'same' ? content : markText(content, part.type))
				}
			}
		} else {
			const content = sliceContent(source, 0, source.text.length, change.type === 'removed' ? 'original' : 'updated')
			block.append(change.type === 'same' ? content : markText(content, change.type))
		}
		if (source.list) {
			let list = target.lastElementChild
			if (!list?.matches(`${source.list}.comparison-list`)) {
				list = node(source.list, 'comparison-list')
				target.append(list)
			}
			list.append(block)
		} else target.append(block)
	}
	if (connectPassages) connectMovedPassages(target)
}
