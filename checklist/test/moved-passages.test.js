import test from 'node:test'
import assert from 'node:assert/strict'
import { findMovedPassages } from '../src/moved-passages.js'

const plain = text => ({ text })
function citation(text, label, href) {
	const start = text.indexOf(label)
	return { text, references: [{ start, end: start + label.length, href }] }
}
const wording = (blocks, range) => blocks[range.index].text.slice(range.start, range.end)

test('moved phrases include their surrounding words and reformatted citations', () => {
	const before = [citation('The paper is accompanied by a data statement (see Bender and Friedman, 2018) describing the population.', 'Bender and Friedman, 2018', 'https://aclanthology.org/Q18-1041.pdf')]
	const after = [citation('Include demographics as part of a data statement (see Bender and Friedman (2018)).', 'Bender and Friedman (2018)', 'https://aclanthology.org/Q18-1041/')]
	const moves = findMovedPassages(before, after)
	assert.equal(moves.length, 1)
	assert.equal(wording(before, moves[0].original[0]), 'a data statement (see Bender and Friedman, 2018)')
	assert.equal(wording(after, moves[0].updated[0]), 'a data statement (see Bender and Friedman (2018)).')
})

test('passages without links are matched across paragraphs, ignoring formatting', () => {
	const before = [plain('Earlier studies collected personal identifying information (PII) from volunteers.')]
	const after = [plain('Provide recruitment details.'), plain('Minimize personal identifying information, PII, in published data.')]
	const moves = findMovedPassages(before, after)
	assert.equal(moves.length, 1)
	assert.equal(wording(before, moves[0].original[0]), 'personal identifying information (PII)')
	assert.equal(wording(after, moves[0].updated[0]), 'personal identifying information, PII,')
})

test('scattered words and generic short phrases do not create jump links', () => {
	assert.deepEqual(findMovedPassages(
		[plain('If you have the data, carefully consider risks before release.')],
		[plain('If you have the resources, report results after evaluation.')],
	), [])
	for (const phrase of ['an important role in', 'are strongly encouraged to', 'to a question is not']) {
		assert.deepEqual(findMovedPassages([plain(`Before ${phrase} research.`)], [plain(`After ${phrase} documentation.`)]), [])
	}
})

test('the longest shared passage has a single marker, including its citation', () => {
	const before = [citation('Earlier: document a data statement (see Source) with relevant demographic information.', 'Source', 'https://example.org/source')]
	const after = [citation('Now: document a data statement (see Source) with relevant demographic information.', 'Source', 'https://example.org/source')]
	const moves = findMovedPassages(before, after)
	assert.equal(moves.length, 1)
	assert.equal(wording(after, moves[0].updated[0]), 'document a data statement (see Source) with relevant demographic information.')
})

test('repeated passages share a group without overlapping or duplicating targets', () => {
	const before = [plain('Protect personal identifying information in datasets.')]
	const after = [plain('Protect personal identifying information in datasets.'), plain('Protect personal identifying information in datasets.')]
	const moves = findMovedPassages(before, after)
	assert.equal(moves.length, 1)
	assert.equal(moves[0].original.length, 1)
	assert.equal(moves[0].updated.length, 2)
})

test('a differently named retained reference is still recognized on its own', () => {
	const before = [citation('See the old paper title for details.', 'the old paper title', 'https://dl.acm.org/doi/pdf/10.1145/123')]
	const after = [citation('Consider Author (2020) when planning experiments.', 'Author (2020)', 'https://dl.acm.org/doi/10.1145/123')]
	assert.equal(findMovedPassages(before, after).length, 1)
	assert.deepEqual(findMovedPassages(before, [citation('Different author.', 'Different author', 'https://example.org/elsewhere')]), [])
})

test('nearly copied passages bridge a word replacement before an exact ending', () => {
	const before = [plain('Pre-empting questions that would otherwise be asked in the author response period.')]
	const after = [plain('Pre-empting common questions about ethical issues that would otherwise be asked during the author response period; and')]
	const moves = findMovedPassages(before, after)
	assert.equal(moves.length, 1)
	assert.equal(wording(before, moves[0].original[0]), 'that would otherwise be asked in the author response period.')
	assert.equal(wording(after, moves[0].updated[0]), 'that would otherwise be asked during the author response period;')
})

test('stakeholder matches extend across a deleted word in either direction', () => {
	const before = [plain('Consider different stakeholders that could be impacted by your work.')]
	const after = [plain('Consider which stakeholders could be impacted by your work, described who your work benefits.')]
	for (const [original, updated] of [[before, after], [after, before]]) {
		const moves = findMovedPassages(original, updated)
		assert.equal(moves.length, 1)
		assert.match(wording(original, moves[0].original[0]), /^stakeholders (that )?could be impacted by your work[.,]$/u)
		assert.match(wording(updated, moves[0].updated[0]), /^stakeholders (that )?could be impacted by your work[.,]$/u)
	}
})

test('nearly copied text can create a new link without a qualifying exact phrase', () => {
	const before = [plain('The experimental setup should likely be described in the main body of the paper.')]
	const after = [plain('Key experimental details should be described in the main paper so that reviewers can understand your results.')]
	const moves = findMovedPassages(before, after)
	assert.equal(moves.length, 1)
	assert.equal(wording(before, moves[0].original[0]), 'should likely be described in the main')
	assert.equal(wording(after, moves[0].updated[0]), 'should be described in the main')
})

test('two small edits join a long passage while rewritten openings stay outside matches', () => {
	const before = [plain('Earlier: under or overexposure of specific languages, topics, or applications at the expense of others.')]
	const after = [plain('Now: under- or over-exposure of specific languages, topics, or applications at the expense of others.')]
	const moves = findMovedPassages(before, after)
	assert.equal(moves.length, 1)
	assert.equal(wording(before, moves[0].original[0]), before[0].text.slice('Earlier: '.length))
	assert.equal(wording(after, moves[0].updated[0]), after[0].text.slice('Now: '.length))
	const original = [plain('Not answering positively to a question is not grounds for rejection.')]
	const updated = [plain('Answering "No" to a question is not inherently grounds for rejection.')]
	const limited = findMovedPassages(original, updated)
	assert.equal(limited.length, 1)
	assert.equal(wording(original, limited[0].original[0]), 'to a question is not grounds for rejection.')
	assert.equal(wording(updated, limited[0].updated[0]), 'to a question is not inherently grounds for rejection.')
})

test('repeated nearly copied passages share one pair of labels', () => {
	const before = [plain('Describe stakeholders that could be impacted by your work.')]
	const after = [plain('Identify stakeholders could be impacted by your work.'), plain('List stakeholders could be impacted by your work.')]
	const moves = findMovedPassages(before, after)
	assert.equal(moves.length, 1)
	assert.equal(moves[0].original.length, 1)
	assert.equal(moves[0].updated.length, 2)
})

test('the excluded policy references and ethics-board phrase do not create jump links', () => {
	assert.deepEqual(findMovedPassages([plain('If an ethics review board was involved.')], [plain('Approved by an ethics review board, with conditions.')]), [])
	const code = 'https://www.aclweb.org/portal/content/acl-code-ethics'
	assert.deepEqual(findMovedPassages(
		[citation('Adhere to the ACL code of ethics.', 'ACL code of ethics', code)],
		[citation('Follow the ACL Code of Ethics.', 'ACL Code of Ethics', code)],
	), [])
	const policy = 'https://www.aclweb.org/adminwiki/index.php/ACL_Policy_on_Publication_Ethics#Guidelines_for_Generative_Assistance_in_Authorship'
	assert.deepEqual(findMovedPassages(
		[citation('Any use of AI assistants has to conform with the ACL publications ethics policy, especially with respect to authorship criteria.', 'ACL publications ethics policy', policy)],
		[citation('Any use of AI assistants has to conform with the ACL Policy on Publication Ethics, especially with respect to authorship criteria.', 'ACL Policy on Publication Ethics', policy)],
	), [])
})
