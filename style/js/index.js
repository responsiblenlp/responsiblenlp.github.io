// Copy the BibTeX entry to the clipboard.
document.querySelectorAll('[data-copy-target]').forEach(button => {
	const target = document.getElementById(button.dataset.copyTarget)
	if (!target) return
	button.addEventListener('click', async () => {
		try {
			await navigator.clipboard.writeText(target.textContent)
			button.classList.add('is-done')
			button.textContent = 'Copied'
			setTimeout(() => {
				button.classList.remove('is-done')
				button.textContent = 'Copy'
			}, 2000)
		} catch {
			const range = document.createRange()
			range.selectNodeContents(target)
			const selection = window.getSelection()
			selection.removeAllRanges()
			selection.addRange(range)
		}
	})
})
