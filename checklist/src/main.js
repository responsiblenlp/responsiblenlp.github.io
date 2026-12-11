// Interactive checklist built by Rayo Verweij (https://github.com/rayoverweij)
import { initializeComparison } from './comparison.js'
import { initializeNotice } from './notice.js'
import { initializeNavigation } from './navigation.js'

const STORAGE_KEY = 'acl-responsible-research-checklist:v1'
const form = document.querySelector('#checklist')
const sections = [...form.querySelectorAll('.checklist-section')]
const answerIds = [...new Set([...form.querySelectorAll('input[type="radio"]')].map(input => input.name.replace(/-choice$/, '')))]
const disclosures = [...document.querySelectorAll('.checklist-content details')]
const saveStatus = document.querySelector('#save-status')
const sectionStatus = document.querySelector('#section-status')
const resetDialog = document.querySelector('#reset-dialog')
const emptyDraft = () => ({ version: 1, answers: {} })
let draft = emptyDraft()
let storageFailed = false
let statusTimer

// Restore only current answer controls from earlier drafts. Old disclosure,
// writing-area expansion and removed section explanation settings are ignored.
function restoreDraft() {
	try {
		const saved = localStorage.getItem(STORAGE_KEY)
		if (!saved) return

		const parsed = JSON.parse(saved)
		if (parsed.version !== 1 || !parsed.answers || typeof parsed.answers !== 'object') {
			throw new Error('Invalid saved checklist')
		}

		for (const id of answerIds) {
			const savedAnswer = parsed.answers[id]
			if (!savedAnswer) continue

			const choices = form.querySelectorAll(`[name="${id}-choice"]`)
			const selected = [...choices].find(input => input.value === savedAnswer.choice)
			const textarea = form.elements.namedItem(`${id}-text`)
			if (selected) selected.checked = true
			if (textarea) textarea.value = typeof savedAnswer.text === 'string' ? savedAnswer.text : ''
			draft.answers[id] = {
				choice: selected?.value ?? '',
				text: textarea?.value ?? '',
			}
		}

		saveStatus.textContent = 'Your saved progress has been restored.'
	} catch {
		storageFailed = true
		saveStatus.classList.add('save-error')
		saveStatus.textContent = 'Saved progress could not be loaded. Keep this page open and download a PDF before leaving.'
	}
}

function saveDraft() {
	clearTimeout(statusTimer)
	try {
		localStorage.setItem(STORAGE_KEY, JSON.stringify(draft))
		storageFailed = false
		saveStatus.classList.remove('save-error')
		statusTimer = setTimeout(() => {
			saveStatus.textContent = 'All changes saved in this browser.'
		}, 600)
	} catch {
		storageFailed = true
		saveStatus.classList.add('save-error')
		saveStatus.textContent = 'Changes could not be saved. Keep this page open and download a PDF before leaving.'
	}
}

function updateSectionVisibility() {
	for (const section of sections) {
		const id = section.id.replace('section-', '')
		section.querySelector('.section-questions').hidden = draft.answers[id]?.choice === 'No'
	}
}

form.addEventListener('submit', event => event.preventDefault())
form.addEventListener('input', event => {
	const input = event.target
	if (!(input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement)) return

	const id = input.name.replace(/-(choice|text)$/, '')
	if (!answerIds.includes(id)) return

	draft.answers[id] = {
		choice: form.elements.namedItem(`${id}-choice`).value,
		text: form.elements.namedItem(`${id}-text`)?.value ?? '',
	}
	updateSectionVisibility()
	saveDraft()

	// Only the section radios hide content. Keeping answers in place lets authors
	// switch back to Yes without losing work, including after reloading the page.
	if (input instanceof HTMLInputElement && document.getElementById(`section-${id}`)) {
		sectionStatus.textContent = input.value === 'No'
			? `Section ${id} questions are hidden. Existing responses have been kept.`
			: `Section ${id} questions are shown.`
	}
})

document.querySelector('#reset').addEventListener('click', () => resetDialog.showModal())
document.querySelector('#cancel-reset').addEventListener('click', () => resetDialog.close())
document.querySelector('#confirm-reset').addEventListener('click', () => {
	clearTimeout(statusTimer)
	draft = emptyDraft()
	form.reset()
	form.querySelectorAll('textarea').forEach(textarea => {
		textarea.value = ''
		textarea.style.height = ''
	})
	form.querySelectorAll('input[type="radio"]').forEach(input => {
		input.checked = false
	})
	disclosures.forEach(details => { details.open = false })
	sectionStatus.textContent = ''
	document.querySelector('#pdf-status').textContent = ''
	document.querySelector('#print-fallback').hidden = true
	updateSectionVisibility()
	updatePrintResponses()

	try {
		localStorage.removeItem(STORAGE_KEY)
		storageFailed = false
		saveStatus.classList.remove('save-error')
		saveStatus.textContent = 'Your progress has been reset.'
	} catch {
		storageFailed = true
		saveStatus.classList.add('save-error')
		saveStatus.textContent = 'Inputs cleared, but browser storage could not be cleared. Please clear this site\'s stored data in your browser settings.'
	}
	resetDialog.close()
})

// Both export paths use the current HTML and inputs. Editing index.html therefore
// updates the webpage, downloaded PDF and browser printout together.
function readChecklist() {
	return sections.map(section => {
		const id = section.id.replace('section-', '')
		return {
			id,
			title: section.querySelector('h2').textContent.trim(),
			questions: [...section.querySelectorAll('.question')].map(question => ({
				id: question.id,
				title: question.querySelector('h3').textContent.trim(),
			})),
		}
	})
}

function updatePrintResponses() {
	for (const id of answerIds) {
		const choice = form.elements.namedItem(`${id}-choice`).value
		const text = form.elements.namedItem(`${id}-text`)?.value ?? ''
		document.querySelector(`[data-print-choice="${id}"]`).textContent = choice || 'Not answered'
		const printText = document.querySelector(`[data-print-text="${id}"]`)
		if (printText) printText.textContent = text
	}
}

window.addEventListener('beforeprint', updatePrintResponses)
document.querySelector('#print-pdf').addEventListener('click', () => {
	updatePrintResponses()
	window.print()
})

document.querySelector('#download-pdf').addEventListener('click', async event => {
	const button = event.currentTarget
	const status = document.querySelector('#pdf-status')
	if (button.getAttribute('aria-disabled') === 'true') return

	const title = document.querySelector('h1').textContent.trim()
	const content = readChecklist()
	const answers = structuredClone(draft.answers)
	button.setAttribute('aria-disabled', 'true')
	status.textContent = 'Preparing your PDF…'

	try {
		const { downloadPdf } = await import('./pdf.js')
		await downloadPdf(title, content, answers)
		status.textContent = 'Your PDF is ready. Check your browser\'s downloads.'
	} catch (error) {
		status.textContent = error instanceof Error && error.message === 'unsupported-characters'
			? 'Some characters in this checklist need your browser\'s fonts. Use "Print / Save as PDF" below to keep those characters.'
			: 'The PDF could not be generated. Your answers are still here. Try again or use "Print / Save as PDF" below.'
		document.querySelector('#print-fallback').hidden = false
	} finally {
		button.removeAttribute('aria-disabled')
	}
})

window.addEventListener('beforeunload', event => {
	const hasResponses = Object.values(draft.answers).some(answer => answer.choice || answer.text.trim())
	if (storageFailed && hasResponses) {
		event.preventDefault()
		event.returnValue = ''
	}
})

restoreDraft()
updateSectionVisibility()
initializeNotice()
initializeNavigation()
initializeComparison()
