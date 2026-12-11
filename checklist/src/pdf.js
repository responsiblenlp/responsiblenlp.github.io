import { jsPDF } from 'jspdf'

export function downloadPdf(title, sections, answers) {
	const exportedSections = sections.map(section => ({
		...section,
		questions: section.id !== 'A' && answers[section.id]?.choice === 'No' ? [] : section.questions,
	}))
	const exportedAnswerIds = exportedSections.flatMap(section => [section.id, ...section.questions.map(question => question.id)])
	const pdf = new jsPDF({ unit: 'pt', format: 'a4', compress: true, putOnlyUsedFonts: true })
	pdf.setFont('helvetica', 'normal')
	pdf.setLanguage('en-GB')
	pdf.setProperties({ title, subject: 'Checklist questions and author responses', creator: 'ACL Responsible Research Checklist' })

	// Helvetica uses WinAnsi encoding. Check only exported text; browser printing
	// supplies system fonts and complex-script shaping for everything else.
	const encoding = pdf.getFont().metadata.Unicode.encoding.WinAnsiEncoding
	const exportedText = [
		title,
		...exportedSections.flatMap(section => [section.title, ...section.questions.map(question => question.title)]),
		...exportedAnswerIds.flatMap(id => [answers[id]?.choice ?? '', answers[id]?.text ?? '']),
	]
	for (const content of exportedText) {
		for (const character of content) {
			const code = character.codePointAt(0)
			if ('\t\n\r'.includes(character) || (code >= 32 && code <= 126) || (code >= 160 && code <= 255) || Object.hasOwn(encoding, code)) continue
			throw new Error('unsupported-characters')
		}
	}

	const margin = 48
	const pageWidth = pdf.internal.pageSize.getWidth()
	const pageHeight = pdf.internal.pageSize.getHeight()
	const width = pageWidth - margin * 2
	const bottom = pageHeight - 54
	let y = margin
	const navy = '#162638'

	function newPage() {
		pdf.addPage()
		y = margin
	}

	function room(height) {
		if (y + height > bottom) newPage()
	}

	function text(content, size = 10, weight = 'normal', gap = 9) {
		pdf.setFont('helvetica', weight)
		pdf.setFontSize(size)
		pdf.setTextColor(navy)
		const lineHeight = size * 1.55
		// Splitting each paragraph separately preserves author line breaks. jsPDF
		// also wraps long unbroken strings, so responses cannot run off the page.
		for (const paragraph of content.replace(/\r\n?/g, '\n').replace(/\t/g, '    ').split('\n')) {
			const lines = pdf.splitTextToSize(paragraph || ' ', width)
			for (const line of lines) {
				room(lineHeight)
				pdf.text(line, margin, y + size)
				y += lineHeight
			}
		}
		y += gap
	}

	function heading(content, size) {
		pdf.setFont('helvetica', 'bold')
		pdf.setFontSize(size)
		const lines = pdf.splitTextToSize(content, width)
		room(lines.length * size * 1.55 + 42)
		text(content, size, 'bold')
	}

	function answer(id) {
		const value = answers[id]
		const choice = value?.choice || 'Not answered'
		text(`Response: ${choice}`, 10, 'bold', 6)
		if (value?.text) text(value.text, 10, 'normal', 14)
		else y += 8
	}

	heading(title, 22)
	text('Questions and author responses', 10)
	for (const section of exportedSections) {
		y += 12
		heading(section.title, 15)
		if (section.id !== 'A') answer(section.id)
		for (const question of section.questions) {
			y += 10
			heading(question.title, 11)
			answer(question.id)
		}
	}

	const pageCount = pdf.getNumberOfPages()
	for (let page = 1; page <= pageCount; page++) {
		pdf.setPage(page)
		pdf.setDrawColor('#b7c0c8')
		pdf.line(margin, pageHeight - 40, pageWidth - margin, pageHeight - 40)
		pdf.setFont('helvetica', 'normal')
		pdf.setFontSize(8)
		pdf.setTextColor('#414e5b')
		pdf.text(title, margin, pageHeight - 25)
		pdf.text(`${page} / ${pageCount}`, pageWidth - margin, pageHeight - 25, { align: 'right' })
	}
	pdf.save('acl-responsible-research-checklist.pdf')
}
