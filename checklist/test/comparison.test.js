import test from 'node:test'
import assert from 'node:assert/strict'
import { comparisonWords, diffWords, diffParagraphs } from '../src/word-diff.js'
import { referenceKey } from '../src/comparison-render.js'
import { comparisonMap, comparisonSections } from '../src/comparison-map.js'
import original from '../src/data/original-checklist.json' with { type: 'json' }

function assertReconstruction(before, after) {
	const diff = diffWords(before, after)
	assert.deepEqual(diff.filter(part => part.type !== 'added').flatMap(part => comparisonWords(part.text)), comparisonWords(before))
	assert.deepEqual(diff.filter(part => part.type !== 'removed').flatMap(part => comparisonWords(part.text)), comparisonWords(after))
	for (const part of diff) {
		const source = part.type === 'removed' ? before.slice(part.beforeStart, part.beforeEnd) : after.slice(part.afterStart, part.afterEnd)
		assert.equal(part.text, (part.prefix ?? '') + source, 'Text offsets preserve the rich source content')
	}
	return diff
}

test('unchanged questions remain unmarked; new and removed text are fully marked', () => {
	const question = original.items.A1.question
	assert.deepEqual(assertReconstruction(question, question).map(({ type, text }) => ({ type, text })), [{ type: 'same', text: question }])
	assert.deepEqual(assertReconstruction('', question).map(({ type, text }) => ({ type, text })), [{ type: 'added', text: question }])
	assert.deepEqual(assertReconstruction(question, '').map(({ type, text }) => ({ type, text })), [{ type: 'removed', text: question }])
	assert.deepEqual(diffWords('', ''), [])
})

test('replacements preserve original and revised words without obsolete punctuation', () => {
	const before = original.items.D4.question
	const after = 'Was the data collection protocol approved by an ethics review board?'
	const diff = assertReconstruction(before, after)
	assert.equal(diff.filter(part => part.type === 'removed').map(part => part.text).join('').trim(), 'or determined exempt')
	assert.equal(diff.some(part => part.type === 'added'), false)
})

test('combined questions, paragraphs and Unicode preserve both word sequences', () => {
	assertReconstruction(
		['B1', 'B2', 'B3'].map(id => original.items[id].question).join('\n\n'),
		'Did you provide all relevant information about pre-existing artifacts, including their creators, license, distribution terms, and intended use?',
	)
	assertReconstruction('Data privacy\n\n“Consent” — α, β and naïve.', 'Privacy and consent\n\n“Consent” — α and β.')
	assertReconstruction(original.items.C1.guidance, original.items.C2.guidance)
})

test('repeated words never disappear or duplicate across edits', () => {
	let seed = 231
	const random = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32)
	const words = ['data', 'the', 'research', 'data', 'terms?', 'α', '\n\n']
	const sample = () => Array.from({ length: Math.floor(random() * 40) }, () => words[Math.floor(random() * words.length)]).join(' ')
	for (let i = 0; i < 200; i++) assertReconstruction(sample(), sample())
})

test('every comparison has valid sources and every original question is accounted for', () => {
	const ids = comparisonSections.flatMap(section => [section.id, ...section.questions])
	assert.deepEqual(new Set(ids), new Set(Object.keys(comparisonMap)))
	const referenced = new Set()
	for (const [id, entry] of Object.entries(comparisonMap)) {
		for (const source of entry.sources) {
			assert.ok(original.items[source], `Missing original source ${source}`)
			referenced.add(source)
		}
		for (const source of entry.passageSources ?? []) {
			assert.ok(ids.indexOf(source) >= 0 && ids.indexOf(source) < ids.indexOf(id), `Passage source ${source} must be rendered before ${id}`)
		}
	}
	for (const id of Object.keys(original.items)) assert.ok(referenced.has(id), `Original ${id} is unaccounted for`)
	assert.equal(comparisonMap.D2.sources.length, 0)
	assert.equal(comparisonMap.C2.sources.length, 0)
})

function assertParagraphReconstruction(before, after) {
	const changes = diffParagraphs(before, after)
	assert.deepEqual(changes.flatMap(change => change.parts.filter(part => part.type !== 'added').flatMap(part => comparisonWords(part.text))), before.flatMap(comparisonWords))
	assert.deepEqual(changes.flatMap(change => change.parts.filter(part => part.type !== 'removed').flatMap(part => comparisonWords(part.text))), after.flatMap(comparisonWords))
	return changes
}

test('a few shared words produce whole-paragraph replacements', () => {
	const before = ['We collected data from volunteers using a survey about their daily routines.']
	const after = ['We evaluated the privacy of models trained on data from public websites.']
	const changes = assertParagraphReconstruction(before, after)
	assert.deepEqual(changes.map(change => change.type), ['removed', 'added'])
	assert.ok(changes.every(change => change.parts.length === 1))
})

test('substantial, coherent retained wording keeps inline changes', () => {
	const before = [original.items.D4.question]
	const after = ['Was the data collection protocol approved by an ethics review board?']
	const changes = assertParagraphReconstruction(before, after)
	assert.deepEqual(changes.map(change => change.type), ['modified'])
	assert.equal(changes[0].parts.filter(part => part.type === 'removed').map(part => part.text).join('').trim(), 'or determined exempt')
})

test('paragraph alignment finds retained passages after insertions and deletions', () => {
	const retained = 'Describe how participants were recruited and how their data was protected during the study.'
	const revised = retained.replace('protected', 'anonymized')
	const before = ['The old opening paragraph is no longer relevant.', retained, 'A final unchanged paragraph.']
	const after = ['A completely new introduction replaces the old account.', 'This paragraph has been added.', revised, 'A final unchanged paragraph.']
	const changes = assertParagraphReconstruction(before, after)
	assert.deepEqual(changes.map(change => change.type), ['removed', 'added', 'added', 'modified', 'same'])
})

test('combined questions retain coherent inline wording and new questions are fully added', () => {
	const before = ['B1', 'B2', 'B3'].map(id => original.items[id].question)
	const after = ['Did you provide all relevant information about any pre-existing artifacts you used, including their creators, their license and distribution terms, and how your work respects the original intended use of the artefact?']
	const changes = assertParagraphReconstruction(before, after)
	assert.equal(changes.filter(change => change.type === 'modified').length, 1)
	assert.equal(changes.filter(change => change.type === 'removed').length, 2)
	assert.deepEqual(assertParagraphReconstruction([], ['Did you report how you considered and mitigated any risks to participants?']).map(change => change.type), ['added'])
	assertParagraphReconstruction(before, [])
	assertParagraphReconstruction([], [])
})

test('an expanded question keeps its original wording inline', () => {
	const before = [original.items.A2.question]
	const after = ['Did you carefully consider and comprehensively discuss the risks of your work (such as dual use, fairness, or privacy considerations), and document efforts taken to mitigate these risks?']
	const changes = assertParagraphReconstruction(before, after)
	assert.equal(changes[0].type, 'modified')
})

test('shared function words alone do not qualify a rewrite for inline changes', () => {
	const changes = assertParagraphReconstruction(
		['Did you present the assumptions in your study and explain how you checked them?'],
		['Did you obtain the permissions for your dataset and document where you stored it?'],
	)
	assert.deepEqual(changes.map(change => change.type), ['removed', 'added'])
})

test('punctuation, whitespace and apostrophe changes produce no change marks', () => {
	for (const [before, after] of [
		['Report risks, costs and limitations.', 'Report risks, costs, and limitations.'],
		['Report risks.\n\nDiscuss costs.', 'Report risks; Discuss costs!'],
		["You're describing the users' data.", 'You’re describing the users’ data.'],
		['Describe pre-existing artifacts.', 'Describe pre existing artifacts'],
		['data\t  privacy', 'data privacy'],
		['...', ' — '],
	]) {
		const changes = assertReconstruction(before, after)
		assert.ok(changes.every(part => part.type === 'same'))
		assert.equal(changes.map(part => part.text).join(''), after)
		assert.equal(diffParagraphs([before], [after])[0].type, 'same')
	}
})

test('retained source matching recognizes equivalent paper URLs without conflating distinct resources', () => {
	for (const [before, after] of [
		['http://www.aclanthology.org/2020.acl-main.485/', 'https://aclanthology.org/2020.acl-main.485.pdf'],
		['https://dl.acm.org/doi/pdf/10.1145/123', 'https://dl.acm.org/doi/10.1145/123#abstract'],
		['https://example.org/resources/', 'https://example.org/resources#checklist'],
	]) assert.equal(referenceKey(before), referenceKey(after))
	assert.notEqual(referenceKey('https://example.org/?paper=1'), referenceKey('https://example.org/?paper=2'))
	assert.notEqual(referenceKey('https://example.org/paper1'), referenceKey('https://example.org/paper2'))
	assert.equal(referenceKey('#A1'), null)
	assert.equal(referenceKey('mailto:example@example.org'), null)
})

test('reordered, duplicated and split paragraphs preserve both complete versions', () => {
	const paragraphs = original.items.A1.guidance.split('\n\n')
	assertParagraphReconstruction(paragraphs, [paragraphs[2], paragraphs[0], paragraphs[0], 'New guidance.', paragraphs[1]])
	assertParagraphReconstruction(['A long paragraph is divided here. More detail follows in the next sentence.'], ['A long paragraph is divided here.', 'More detail follows in the next sentence.'])
})

test('paragraph breaks alone do not mark unchanged wording as removed or added', () => {
	const combined = ['Describe data sources. Report privacy considerations.']
	const split = ['Describe data sources.', 'Report privacy considerations.']
	assert.ok(assertParagraphReconstruction(combined, split).every(change => change.type === 'same'))
	assert.ok(assertParagraphReconstruction(split, combined).every(change => change.type === 'same'))
})
