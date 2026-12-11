// These are content relationships, not a claim about the authors' edit history.
// IDs refer to the saved ARR checklist. Revised wording is read from index.html.
export const comparisonSections = [
	{ id: 'A', title: 'General questions', questions: ['A1', 'A2'] },
	{ id: 'B', title: 'Scientific artifacts', questions: ['B1', 'B2', 'B3', 'B4'] },
	{ id: 'C', title: 'Computational experiments', questions: ['C1', 'C2'] },
	{ id: 'D', title: 'Human participants', questions: ['D1', 'D2', 'D3', 'D4', 'D5'] },
	{ id: 'E', title: 'AI assistants', questions: ['E1'] },
]

export const comparisonMap = {
	A: { label: 'Section heading', sources: ['A'] },
	A1: {
		label: 'Limitations', sources: ['A1'],
	},
	A2: {
		label: 'Risks and mitigation', sources: ['A2'],
	},
	B: { label: 'Section question', sources: ['B'] },
	B1: {
		label: 'Existing artifacts', sources: ['B1', 'B2', 'B3'],
	},
	B2: {
		label: 'Terms for new artifacts', sources: ['B2', 'B3'],
	},
	B3: {
		label: 'Artifact documentation', sources: ['B5', 'B6'],
	},
	B4: {
		label: 'Risks of releasing artifacts', sources: ['B3', 'B4'],
	},
	C: { label: 'Section question', sources: ['C'] },
	C1: {
		label: 'Experimental setup and results', sources: ['C1', 'C2', 'C3', 'C4'],
	},
	C2: {
		label: 'Material resources', sources: [],
		// Link shared wording to deleted text in an earlier revised question,
		// without treating that question as the source of this new question.
		passageSources: ['C1'],
	},
	D: { label: 'Section question', sources: ['D'] },
	D1: {
		label: 'Ethics review', sources: ['D4'],
	},
	D2: {
		label: 'Risks to participants', sources: [],
	},
	D3: {
		label: 'Participant compensation', sources: ['D2'],
	},
	D4: {
		label: 'Informed consent', sources: ['D3'],
	},
	D5: {
		label: 'Sample, recruitment and instructions', sources: ['D1', 'D2', 'D5'],
	},
	E: { label: 'Section question', sources: ['E'] },
	E1: {
		label: 'AI use disclosure', sources: ['E1'],
	},
}
