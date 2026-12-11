// Match lexical words only. Display shared wording with the updated version's
// punctuation and spacing; formatting-only edits never produce change marks.
function wordTokens(text) {
	const matches = [...text.matchAll(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu)]
	return matches.map((match, index) => ({
		key: match[0].replace(/['’]/gu, ''),
		wordStart: match.index,
		wordEnd: match.index + match[0].length,
		start: index ? matches[index - 1].index + matches[index - 1][0].length : 0,
		end: index === matches.length - 1 ? text.length : match.index + match[0].length,
	}))
}

export const comparisonWords = text => wordTokens(text).map(token => token.key)

export function diffWords(original, revised) {
	const before = wordTokens(original)
	const after = wordTokens(revised)
	if (!before.length && !after.length) return revised ? [{ type: 'same', text: revised, afterStart: 0, afterEnd: revised.length }] : []
	if (!before.length) return [{ type: 'added', text: revised, afterStart: 0, afterEnd: revised.length }]
	if (!after.length) return [{ type: 'removed', text: original, beforeStart: 0, beforeEnd: original.length }]
	const width = after.length + 1
	const lengths = new Uint32Array((before.length + 1) * width)
	for (let i = before.length - 1; i >= 0; i--) {
		for (let j = after.length - 1; j >= 0; j--) {
			lengths[i * width + j] = before[i].key === after[j].key
				? lengths[(i + 1) * width + j + 1] + 1
				: Math.max(lengths[(i + 1) * width + j], lengths[i * width + j + 1])
		}
	}

	const parts = []
	function append(type, token) {
		const previous = parts.at(-1)
		const startKey = type === 'removed' ? 'beforeStart' : 'afterStart'
		const endKey = type === 'removed' ? 'beforeEnd' : 'afterEnd'
		const source = type === 'removed' ? original : revised
		const start = type === 'removed' ? token.wordStart : token.start
		const end = type === 'removed' ? token.wordEnd : token.end
		if (previous?.type === type) {
			previous[endKey] = end
			previous.text = (previous.prefix ?? '') + source.slice(previous[startKey], end)
		} else {
			// Removed words need a separator, but not obsolete opening punctuation
			// whose matching closing punctuation belongs to retained wording.
			const prefix = type === 'removed' && start > 0 ? ' ' : ''
			parts.push({ type, text: prefix + source.slice(start, end), [startKey]: start, [endKey]: end, ...(prefix ? { prefix } : {}) })
		}
	}
	let i = 0
	let j = 0
	while (i < before.length || j < after.length) {
		if (i < before.length && j < after.length && before[i].key === after[j].key) {
			append('same', after[j++])
			i++
		} else if (i < before.length && (j === after.length || lengths[(i + 1) * width + j] >= lengths[i * width + j + 1])) {
			append('removed', before[i++])
		} else append('added', after[j++])
	}
	return parts
}

// Align paragraphs before comparing words. Expansions and substantial edits
// can stay inline when they retain a meaningful phrase from the shorter text.
const commonWords = new Set('a an and are as at be been being but by can could did do does for from had has have how if in into is it its may might of on or our should so some than that the their them these they this those to was we were what when where whether which who why will with would you your'.split(' '))

export function diffParagraphs(original, revised) {
	const words = comparisonWords
	const beforeWords = original.map(words)
	const afterWords = revised.map(words)
	// Paragraph breaks are whitespace too. A passage that only changes its
	// formatting can use the updated structure without any change marks.
	if (beforeWords.flat().join(' ') === afterWords.flat().join(' ')) {
		return revised.map((text, afterIndex) => ({
			type: 'same', afterIndex,
			parts: [{ type: 'same', text, afterStart: 0, afterEnd: text.length }],
		}))
	}
	const pairs = original.map((before, i) => revised.map((after, j) => {
		if (beforeWords[i].join(' ') === afterWords[j].join(' ')) return { weight: Math.max(1, beforeWords[i].length), parts: diffWords(before, after) }
		const shortest = Math.min(beforeWords[i].length, afterWords[j].length)
		if (!shortest) return null
		const available = new Map()
		for (const word of beforeWords[i]) available.set(word, (available.get(word) ?? 0) + 1)
		let overlap = 0
		for (const word of afterWords[j]) {
			if (available.get(word)) {
				overlap++
				available.set(word, available.get(word) - 1)
			}
		}
		if (overlap / shortest < 0.3) return null
		const parts = diffWords(before, after)
		const unchanged = parts.filter(part => part.type === 'same')
		const runs = unchanged.map(part => words(part.text).length)
		const retained = runs.reduce((sum, length) => sum + length, 0)
		const meaningful = new Set(unchanged.flatMap(part => words(part.text))
			.map(word => word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''))
			.filter(word => word.length > 2 && !commonWords.has(word) && !/^[a-e]\d+$/u.test(word)))
		const minimumRun = shortest < 7 ? 1 : 2
		if (retained / shortest < 0.3 || retained < Math.min(4, shortest) || meaningful.size < Math.min(2, shortest) || Math.max(0, ...runs) < minimumRun) return null
		return { weight: retained, parts }
	}))
	const width = revised.length + 1
	const scores = new Float64Array((original.length + 1) * width)
	for (let i = original.length - 1; i >= 0; i--) {
		for (let j = revised.length - 1; j >= 0; j--) {
			scores[i * width + j] = Math.max(
				scores[(i + 1) * width + j],
				scores[i * width + j + 1],
				pairs[i][j] ? pairs[i][j].weight + scores[(i + 1) * width + j + 1] : 0,
			)
		}
	}

	const result = []
	let removed = []
	let added = []
	function flush() {
		result.push(...removed, ...added)
		removed = []
		added = []
	}
	let i = 0
	let j = 0
	while (i < original.length || j < revised.length) {
		const pair = pairs[i]?.[j]
		if (pair && scores[i * width + j] === pair.weight + scores[(i + 1) * width + j + 1]) {
			flush()
			result.push({ type: pair.parts.every(part => part.type === 'same') ? 'same' : 'modified', beforeIndex: i++, afterIndex: j++, parts: pair.parts })
		} else if (i < original.length && (j === revised.length || scores[(i + 1) * width + j] >= scores[i * width + j + 1])) {
			removed.push({ type: 'removed', beforeIndex: i, parts: [{ type: 'removed', text: original[i++] }] })
		} else {
			added.push({ type: 'added', afterIndex: j, parts: [{ type: 'added', text: revised[j++] }] })
		}
	}
	flush()
	return result
}
