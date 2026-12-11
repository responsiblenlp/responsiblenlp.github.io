const commonWords = new Set('a an and are as at be been being but by can could did do does for from had has have how if in into is it its may might not of on or our out should so some than that the their them these they this those to was we were what when where whether which who why will with would you your'.split(' '))

// These recurring policy references and generic wording are not useful moves.
// Identify them by content so exclusions survive changes to marker numbering.
const excludedReferences = new Set([
	'aclweb.org/portal/content/acl-code-ethics',
	'aclweb.org/adminwiki/index.php/ACL_Policy_on_Publication_Ethics',
])
const excludedPhrases = new Set(['an ethics review board'])

export function referenceKey(href) {
	if (!/^https?:\/\//iu.test(href)) return null
	try {
		const url = new URL(href)
		const host = url.hostname.toLowerCase().replace(/^www\./u, '')
		let path = url.pathname.replace(/\/$/u, '')
		if (host === 'aclanthology.org') path = path.replace(/\.pdf$/iu, '')
		if (host === 'dl.acm.org') path = path.replace(/^\/doi\/(pdf|abs)\//u, '/doi/')
		return host + path + url.search
	} catch {
		return null
	}
}

function tokens({ text, references = [] }) {
	const result = []
	let offset = 0
	function words(end) {
		for (const match of text.slice(offset, end).matchAll(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu)) {
			result.push({ key: match[0].toLowerCase().replace(/['’]/gu, ''), start: offset + match.index, end: offset + match.index + match[0].length })
		}
	}
	for (const reference of references) {
		const key = referenceKey(reference.href)
		if (!key) continue
		words(reference.start)
		// Match a citation as a unit even when its displayed author/title changes.
		result.push({ key: `source:${key}`, start: reference.start, end: reference.end, reference: true })
		offset = reference.end
	}
	words(text.length)
	return result
}

function passageRange(block, words, start, length, index) {
	let first = words[start].start
	let last = words[start + length - 1].end
	while (first > 0 && /[(\[“‘"]/u.test(block.text[first - 1])) first--
	while (last < block.text.length && /[)\]”’".,;:!?]/u.test(block.text[last])) last++
	return { index, start: first, end: last }
}

// Join exact stretches across up to two word edits when at least 85% of the
// passage is copied. Both ends must match, so nearby rewritten prose stays out.
function sharedPhrases(left, right, visit) {
	function extend(startLeft, startRight, endLeft, endRight, shared, edits) {
		const length = Math.max(endLeft - startLeft, endRight - startRight)
		if (!edits || (shared.length >= 6 && shared.length / length >= 0.85)) {
			visit(startLeft, startRight, endLeft, endRight, shared)
		}
		const remaining = 2 - edits
		for (let skipLeft = 0; skipLeft <= remaining; skipLeft++) {
			for (let skipRight = 0; skipRight <= remaining; skipRight++) {
				if (!skipLeft && !skipRight) continue
				const i = endLeft + skipLeft
				const j = endRight + skipRight
				let count = 0
				while (left[i + count] && right[j + count] && left[i + count].key === right[j + count].key) count++
				if (count) extend(startLeft, startRight, i + count, j + count, [...shared, ...left.slice(i, i + count)], edits + Math.max(skipLeft, skipRight))
			}
		}
	}
	for (let i = 0; i < left.length; i++) {
		for (let j = 0; j < right.length; j++) {
			if (left[i].key !== right[j].key || (i && j && left[i - 1].key === right[j - 1].key)) continue
			let length = 0
			while (left[i + length] && right[j + length] && left[i + length].key === right[j + length].key) length++
			extend(i, j, i + length, j + length, left.slice(i, i + length), 0)
		}
	}
}

// Prefer maximal matches, and let repeated occurrences share jump labels.
export function findMovedPassages(original, updated) {
	const before = original.map(tokens)
	const after = updated.map(tokens)
	const candidates = []
	for (const [beforeIndex, left] of before.entries()) {
		for (const [afterIndex, right] of after.entries()) {
			sharedPhrases(left, right, (i, j, endLeft, endRight, shared) => {
				const length = shared.length
				const hasReference = shared.some(word => word.reference)
				const meaningful = new Set(shared.filter(word => word.key.length > 2 && !commonWords.has(word.key)).map(word => word.key))
				if (!hasReference && (length < 4 || meaningful.size < 2 || (length < 6 && meaningful.size < 3))) return
				const beforeKey = left.slice(i, endLeft).map(word => word.key).join(' ')
				const afterKey = right.slice(j, endRight).map(word => word.key).join(' ')
				const containsExcludedReference = [...left.slice(i, endLeft), ...right.slice(j, endRight)].some(word => word.reference && excludedReferences.has(word.key.slice('source:'.length)))
				if (excludedPhrases.has(beforeKey) || excludedPhrases.has(afterKey) || containsExcludedReference) return
				candidates.push({
					key: JSON.stringify([beforeKey, afterKey]), length,
					original: passageRange(original[beforeIndex], left, i, endLeft - i, beforeIndex),
					updated: passageRange(updated[afterIndex], right, j, endRight - j, afterIndex),
				})
			})
		}
	}
	const groups = new Map()
	const used = { original: [], updated: [] }
	const same = (a, b) => a.index === b.index && a.start === b.start && a.end === b.end
	for (const candidate of candidates.sort((a, b) => b.length - a.length)) {
		const sides = ['original', 'updated']
		if (sides.some(side => used[side].some(range => range.index === candidate[side].index && range.start < candidate[side].end && candidate[side].start < range.end && !(range.key === candidate.key && same(range, candidate[side]))))) continue
		if (!groups.has(candidate.key)) groups.set(candidate.key, { original: [], updated: [] })
		const group = groups.get(candidate.key)
		for (const side of sides) {
			if (group[side].some(range => same(range, candidate[side]))) continue
			group[side].push(candidate[side])
			used[side].push({ ...candidate[side], key: candidate.key })
		}
	}
	return [...groups.values()].sort((a, b) => a.original[0].index - b.original[0].index || a.original[0].start - b.original[0].start)
}
