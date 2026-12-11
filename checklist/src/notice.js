let refresh = () => {}

export function updateNotice() {
	refresh()
}

export function initializeNotice() {
	const notice = document.querySelector('#prototype-notice')
	const slot = document.querySelector('.prototype-notice-slot')
	const sidebar = document.querySelector('.sidebar')
	const content = notice.querySelector('.notice-content')
	const compact = notice.querySelector('.notice-compact-text')
	let geometry
	let frame
	let lastOffset = 0

	function measure() {
		// Measure both endpoints only when the layout changes, never on scroll.
		notice.classList.remove('is-floating')
		slot.style.height = ''
		const expanded = notice.getBoundingClientRect()
		const styles = getComputedStyle(notice)
		const top = parseFloat(styles.getPropertyValue('--notice-float-top'))
		const paddingBlock = parseFloat(styles.paddingTop)
		const paddingInline = parseFloat(styles.paddingLeft)
		const contentWidth = content.getBoundingClientRect().width
		const compactWidth = sidebar.getBoundingClientRect().width
		notice.style.setProperty('--notice-width', `${compactWidth}px`)
		notice.classList.add('is-floating')
		const compactHeight = compact.getBoundingClientRect().height + 26
		geometry = { expanded, top, paddingBlock, paddingInline, contentWidth, compactWidth, compactHeight }
		document.documentElement.style.setProperty('--notice-compact-offset', `${top + compactHeight + 12}px`)
		refresh()
	}

	refresh = () => {
		if (!geometry) return
		const { expanded, top, paddingBlock, paddingInline, contentWidth, compactWidth, compactHeight } = geometry
		const bounds = slot.getBoundingClientRect()
		const floating = bounds.top <= top
		// Each pixel scrolled consumes one pixel of the expanded notice's height.
		// Its bottom stays aligned with the reserved space until fully collapsed.
		const distance = Math.max(1, expanded.height - compactHeight)
		const consumed = Math.min(distance, Math.max(0, top - bounds.top))
		// Let the full text scroll past before morphing into the compact card.
		// This also keeps long mobile notices readable throughout the collapse.
		const morphDistance = Math.min(120, distance)
		const progress = Math.max(0, 1 - (distance - consumed) / morphDistance)
		const textProgress = Math.min(1, progress * 4)
		const interpolate = (from, to) => from + (to - from) * progress
		const height = expanded.height - consumed
		slot.style.height = floating ? `${expanded.height}px` : ''
		notice.style.setProperty('--notice-left', `${bounds.left}px`)
		notice.style.setProperty('--notice-width', `${interpolate(expanded.width, compactWidth)}px`)
		notice.style.setProperty('--notice-height', `${height}px`)
		notice.style.setProperty('--notice-padding-block', `${interpolate(paddingBlock, 12)}px`)
		notice.style.setProperty('--notice-padding-inline', `${interpolate(paddingInline, 16)}px`)
		notice.style.setProperty('--notice-content-width', `${contentWidth}px`)
		notice.style.setProperty('--notice-content-shift', `${-consumed}px`)
		notice.style.setProperty('--notice-content-opacity', 1 - textProgress)
		notice.style.setProperty('--notice-compact-opacity', textProgress)
		notice.classList.toggle('is-floating', floating)
		content.inert = textProgress >= 0.5
		content.setAttribute('aria-hidden', String(textProgress >= 0.5))
		compact.setAttribute('aria-hidden', String(textProgress < 0.5))
		const offset = floating ? top + height + 12 : 0
		if (offset === lastOffset) return
		lastOffset = offset
		document.documentElement.style.setProperty('--notice-offset', `${offset}px`)
		window.dispatchEvent(new Event('noticechange'))
	}

	window.addEventListener('scroll', () => {
		if (frame) return
		frame = requestAnimationFrame(() => {
			frame = null
			refresh()
		})
	}, { passive: true })
	window.addEventListener('resize', measure)
	document.fonts.ready.then(measure)
	measure()
}
