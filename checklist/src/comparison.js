import original from './data/original-checklist.json'
import { comparisonMap, comparisonSections } from './comparison-map.js'
import { appendTracked, connectMovedPassages, fragment, paragraphs } from './comparison-render.js'
import { updateNotice } from './notice.js'
import { closeNavigation } from './navigation.js'

const cleanText = text => text.replace(/\s+/gu, ' ').trim()
const node = (tag, className, text) => {
	const element = document.createElement(tag)
	if (className) element.className = className
	if (text !== undefined) element.textContent = text
	return element
}

export function initializeComparison() {
	const sidebar = document.querySelector('.sidebar')
	const normalNavigation = document.querySelector('#checklist-navigation')
	const contentsNavigation = document.querySelector('.contents-navigation')
	const sectionLinks = [...normalNavigation.querySelectorAll('[data-section]')]
	const formContent = document.querySelector('.checklist-content')
	const content = document.querySelector('#comparison-content')
	const map = document.querySelector('#comparison-map')
	const mapNavigation = document.querySelector('.comparison-map')
	const toggle = document.querySelector('#toggle-changes')
	const skipLink = document.querySelector('.skip-link')
	const mobile = window.matchMedia('(max-width: 900px)')
	const ids = comparisonSections.flatMap(section => [section.id, ...section.questions])
	const revised = Object.fromEntries(ids.map(id => {
		const heading = document.getElementById(`${id}-title`)
		const container = heading.closest('.question, .section-heading')
		const prose = id.length === 1
			? [...container.querySelectorAll('.section-intro')]
			: [...container.querySelectorAll('.question-intro, .disclosure-content')]
		return [id, {
			question: cleanText(heading.textContent).replace(/^[A-E]\d*\.\s*/u, ''),
			guidanceHtml: prose.map(element => element.innerHTML).join('\n'),
		}]
	}))
	const revisedIntro = document.querySelector('#introduction').innerHTML
	const revisedAnswering = document.querySelector('#answering-guidelines .disclosure-content').innerHTML
	const documents = new Map()
	const labels = { original: 'Original', changes: 'Tracked changes', updated: 'Updated' }
	let view = 'updated'
	let preferredRevisedId = 'A1'
	let scrollFrame

	function anchorId(version, id) {
		return version === 'updated' ? (id.length === 1 ? `section-${id}` : id) : `comparison-${version}-${id}`
	}

	function makeAnchor(element, version, id) {
		element.id = anchorId(version, id)
		element.dataset.comparisonAnchor = id
		element.tabIndex = -1
		return element
	}

	function renderDocument(version) {
		if (documents.has(version)) return documents.get(version)
		const guidanceById = new Map()
		const reading = node('div', 'comparison-document')
		reading.id = `comparison-document-${version}`
		reading.tabIndex = -1
		reading.setAttribute('role', 'region')
		reading.setAttribute('aria-label', `${labels[version]} checklist`)
		const intro = makeAnchor(node('div', 'prose comparison-introduction'), version, 'introduction')
		if (version === 'changes') appendTracked(intro, paragraphs(original.introductionHtml), paragraphs(revisedIntro))
		else intro.append(fragment(version === 'original' ? original.introductionHtml : revisedIntro))
		reading.append(intro)

		const answering = makeAnchor(node('details', 'disclosure comparison-answering'), version, 'answering-guidelines')
		answering.append(node('summary', '', 'Guidelines for answering checklist questions'))
		const answeringText = node('div', 'disclosure-content prose')
		if (version === 'changes') appendTracked(answeringText, paragraphs(original.answeringGuidelinesHtml), paragraphs(revisedAnswering))
		else answeringText.append(fragment(version === 'original' ? original.answeringGuidelinesHtml : revisedAnswering))
		answering.append(answeringText)
		reading.append(answering)

		for (const section of comparisonSections) {
			const group = node('section', 'comparison-section')
			const heading = makeAnchor(node('div', 'comparison-section-heading'), version, section.id)
			if (version === 'changes') {
				appendTracked(heading, [{ text: `${section.id}. ${original.items[section.id].question}` }], [{ text: `${section.id}. ${revised[section.id].question}` }], 'h2')
			} else heading.append(node('h2', '', `${section.id}. ${(version === 'original' ? original.items : revised)[section.id].question}`))
			group.append(heading)
			const sectionIntro = node('div', 'prose')
			if (version === 'changes') appendTracked(sectionIntro, paragraphs(original.items[section.id].guidanceHtml), paragraphs(revised[section.id].guidanceHtml))
			else sectionIntro.append(fragment((version === 'original' ? original.items : revised)[section.id].guidanceHtml))
			group.append(sectionIntro)

			const questionIds = version === 'original'
				? Object.keys(original.items).filter(id => id.startsWith(section.id) && id.length > 1)
				: section.questions
			for (const id of questionIds) {
				const question = makeAnchor(node('article', 'comparison-question'), version, id)
				const wording = node('div', 'comparison-question-wording')
				const guidance = node('div', 'prose comparison-question-guidance')
				if (version === 'changes') {
					const sources = comparisonMap[id].sources
					appendTracked(wording, sources.map(source => ({ text: `${source}. ${original.items[source].question}` })), [{ text: `${id}. ${revised[id].question}` }], 'h3')
					appendTracked(guidance, sources.flatMap(source => paragraphs(original.items[source].guidanceHtml)), paragraphs(revised[id].guidanceHtml))
					for (const source of comparisonMap[id].passageSources ?? []) {
						connectMovedPassages(guidance, guidanceById.get(source))
					}
				} else {
					const item = (version === 'original' ? original.items : revised)[id]
					wording.append(node('h3', '', `${id}. ${item.question}`))
					guidance.append(fragment(item.guidanceHtml))
				}
				question.append(wording, guidance)
				guidanceById.set(id, guidance)
				group.append(question)
			}
			reading.append(group)
		}
		// Keep internal references within the version being read.
		for (const link of reading.querySelectorAll('a[href^="#"]')) {
			const id = link.getAttribute('href').slice(1).replace(/^section-/, '')
			if (ids.includes(id) || id === 'introduction') link.href = `#${anchorId(version, id)}`
		}
		reading.hidden = true
		content.append(reading)
		documents.set(version, reading)
		return reading
	}

	function mapLink(id, version, text, revisedId) {
		const link = node('a', '', text)
		link.href = `#${anchorId(version, id)}`
		link.dataset.mapId = id
		link.dataset.mapVersion = version
		if (revisedId) link.dataset.mapRevisedId = revisedId
		link.title = `${version === 'original' ? 'Original' : 'Updated'} ${id}: ${(version === 'original' ? original.items : revised)[id].question}`
		link.addEventListener('click', event => {
			if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
			event.preventDefault()
			preferredRevisedId = revisedId ?? id
			const nextView = version === 'original' || (version === 'updated' && view === 'changes') ? 'changes' : version
			const target = version === 'original' ? revisedId ?? id : id
			showVersion(nextView, target)
			goTo(target, true)
		})
		return link
	}

	const columns = node('div', 'comparison-map-columns')
	columns.append(node('span', '', 'Original'), node('span', '', 'Updated'))
	map.append(columns)
	for (const section of comparisonSections) {
		const group = node('section', 'comparison-map-group')
		const heading = node('h3')
		const link = node('a', '', `${section.id}. ${section.title}`)
		link.href = `#${anchorId(view, section.id)}`
		link.dataset.mapSection = section.id
		link.addEventListener('click', event => {
			if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
			event.preventDefault()
			goTo(section.id, true)
		})
		heading.append(link)
		group.append(heading)
		const list = node('ul')
		for (const id of section.questions) {
			const { sources, label } = comparisonMap[id]
			const row = node('li', 'comparison-map-row')
			const from = node('span', 'comparison-map-origin')
			if (!sources.length) from.textContent = 'New'
			for (const [index, source] of sources.entries()) {
				if (index) from.append(document.createTextNode(' + '))
				from.append(mapLink(source, 'original', source, id))
			}
			const arrow = node('span', 'comparison-map-arrow', '→')
			arrow.setAttribute('aria-hidden', 'true')
			row.append(from, arrow, mapLink(id, 'updated', `${id}. ${label}`, id))
			list.append(row)
		}
		group.append(list)
		map.append(group)
	}

	function headerOffset(afterJump = false) {
		const noticeOffset = parseFloat(getComputedStyle(document.documentElement).getPropertyValue(afterJump ? '--notice-compact-offset' : '--notice-offset')) || 0
		return mobile.matches ? noticeOffset + sidebar.getBoundingClientRect().height + 16 : 24
	}

	function readingLocation() {
		const candidates = view === 'updated'
			? [...formContent.querySelectorAll('#introduction, #answering-guidelines, .section-heading, .question, #download')]
			: [...documents.get(view).querySelectorAll('[data-comparison-anchor]')]
		const offset = headerOffset()
		const readingLine = offset + Math.min(64, (window.innerHeight - offset) / 4)
		const element = candidates.find(candidate => candidate.getClientRects().length && candidate.getBoundingClientRect().bottom > readingLine)
		if (!element) return view === 'updated' ? 'download' : 'E1'
		return element.dataset.comparisonAnchor ?? (element.matches('.section-heading') ? element.closest('section').id.replace('section-', '') : element.id)
	}

	function correspondingId(id, from, to) {
		if (id === 'download' && to !== 'updated') return 'E1'
		if (from === to || id.length === 1 || !/^[A-E]\d+$/u.test(id)) return id
		if (to === 'original') return comparisonMap[id].sources[0] ?? id[0]
		if (from === 'original') {
			if (comparisonMap[preferredRevisedId]?.sources.includes(id)) return preferredRevisedId
			return ids.find(revisedId => comparisonMap[revisedId].sources.includes(id)) ?? id[0]
		}
		return id
	}

	function highlightNavigation() {
		const id = readingLocation()
		const section = /^[A-E]/u.test(id) ? id[0] : id === 'answering-guidelines' ? 'introduction' : id
		for (const link of sectionLinks) {
			if (link.dataset.section === section) link.setAttribute('aria-current', 'location')
			else link.removeAttribute('aria-current')
		}
		for (const link of map.querySelectorAll('[data-map-id]')) {
			if (view === 'changes' && link.dataset.mapVersion === 'updated' && link.dataset.mapId === id) link.setAttribute('aria-current', 'location')
			else link.removeAttribute('aria-current')
		}
	}

	function queueHighlight() {
		if (scrollFrame) return
		scrollFrame = requestAnimationFrame(() => {
			scrollFrame = null
			highlightNavigation()
		})
	}

	function showVersion(nextView, id) {
		const nextDocument = nextView === 'updated' ? null : renderDocument(nextView)
		for (const reading of documents.values()) reading.hidden = reading !== nextDocument
		view = nextView
		formContent.hidden = view !== 'updated'
		content.hidden = view === 'updated'
		mapNavigation.hidden = view !== 'changes'
		contentsNavigation.hidden = view === 'changes'
		document.querySelector('.sidebar-menu-toggle span').textContent = view === 'changes' ? 'Question map' : 'Contents'
		document.body.dataset.checklistVersion = view
		toggle.setAttribute('aria-pressed', String(view === 'changes'))
		toggle.textContent = view === 'changes' ? 'Back to revised checklist' : 'See tracked changes'
		skipLink.href = view === 'updated' ? '#checklist' : `#comparison-document-${view}`
		for (const link of sectionLinks) {
			link.href = `#${anchorId(view, link.dataset.section)}`
			if (link.dataset.section === 'download') link.closest('li').hidden = view !== 'updated'
			if (link.dataset.section === 'A') link.textContent = view === 'original' ? 'A. For every submission' : 'A. General questions'
		}
		for (const link of map.querySelectorAll('[data-map-section]')) link.href = `#${anchorId('changes', link.dataset.mapSection)}`
		for (const link of map.querySelectorAll('[data-map-version]')) link.href = `#${anchorId('changes', link.dataset.mapRevisedId ?? link.dataset.mapId)}`
		if (id && view !== 'original' && comparisonMap[id]) preferredRevisedId = id
		document.querySelector('#comparison-status').textContent = `Showing ${labels[view].toLowerCase()} checklist.`
		highlightNavigation()
	}

	function goTo(id, updateHash = false, focus = true) {
		let target = document.getElementById(anchorId(view, id))
		if (!target) return
		if (target.closest('[hidden]') && view === 'updated') target = document.getElementById(`section-${id[0]}`)
		if (!target) return
		scrollToTarget(target, updateHash, focus)
	}

	function scrollToTarget(target, updateHash = false, focus = true) {
		closeNavigation()
		if (!target.hasAttribute('tabindex')) target.tabIndex = -1
		window.scrollBy(0, target.getBoundingClientRect().top - headerOffset(true))
		// The first jump can collapse the disclaimer into its floating card.
		updateNotice()
		window.scrollBy(0, target.getBoundingClientRect().top - headerOffset())
		if (focus) target.focus({ preventScroll: true })
		if (updateHash) history.replaceState(null, '', `#${target.id}`)
		highlightNavigation()
	}

	content.addEventListener('click', event => {
		const link = event.target.closest('.retained-marker, .retained-text-link')
		if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
		const target = document.getElementById(link.hash.slice(1))
		if (!target) return
		event.preventDefault()
		scrollToTarget(target, true)
	})

	for (const link of sectionLinks) link.addEventListener('click', event => {
		if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
		event.preventDefault()
		goTo(link.dataset.section, true)
	})
	toggle.addEventListener('click', () => {
		const next = view === 'changes' ? 'updated' : 'changes'
		const id = correspondingId(readingLocation(), view, next)
		const scrolledIntoChecklist = document.querySelector('.workspace').getBoundingClientRect().top < headerOffset()
		showVersion(next, id)
		if (scrolledIntoChecklist) goTo(id, true, false)
		else if (location.hash) history.replaceState(null, '', `#${anchorId(view, id)}`)
	})
	function updateScrollOffset() {
		document.documentElement.style.setProperty('--checklist-scroll-offset', `${headerOffset()}px`)
		queueHighlight()
	}
	window.addEventListener('scroll', queueHighlight, { passive: true })
	window.addEventListener('resize', updateScrollOffset)
	window.addEventListener('noticechange', updateScrollOffset)
	new ResizeObserver(updateScrollOffset).observe(sidebar)
	formContent.addEventListener('input', queueHighlight)
	document.querySelector('#reset-dialog').addEventListener('close', queueHighlight)
	function followHash() {
		if (/^#retained-passage-\d+-(original|updated)-\d+$/u.test(location.hash)) {
			showVersion('changes')
			const target = document.getElementById(location.hash.slice(1))
			if (target) scrollToTarget(target)
			return
		}
		const match = location.hash.match(/^#comparison-(original|changes|updated)-([A-E]\d*|introduction|answering-guidelines)$/u)
		if (match) {
			const [, hashVersion, hashId] = match
			if (/^[A-E]/u.test(hashId) && !(hashVersion === 'original' ? original.items[hashId] : revised[hashId])) return
			const version = hashVersion === 'original' ? 'changes' : hashVersion
			const id = hashVersion === 'original' ? correspondingId(hashId, 'original', 'changes') : hashId
			showVersion(version, id)
			goTo(id)
			return
		}
		const normal = location.hash.match(/^#(section-[A-E]|[A-E]\d+|introduction|answering-guidelines|download|checklist)$/u)
		if (normal) {
			const id = normal[1].replace(/^section-/, '')
			showVersion('updated', id)
			goTo(id)
		}
	}
	window.addEventListener('hashchange', followHash)
	showVersion('updated')
	followHash()
}
