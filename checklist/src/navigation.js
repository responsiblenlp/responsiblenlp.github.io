let close = () => {}

export function closeNavigation() {
	close()
}

export function initializeNavigation() {
	const sidebar = document.querySelector('.sidebar')
	const toggle = document.querySelector('.sidebar-menu-toggle')
	const navigation = document.querySelector('#sidebar-navigation')
	const mobile = window.matchMedia('(max-width: 900px)')

	function setExpanded(expanded) {
		// Keep keyboard focus out of the panel when it becomes hidden.
		if (!expanded && navigation.contains(document.activeElement)) toggle.focus({ preventScroll: true })
		navigation.hidden = !expanded
		toggle.setAttribute('aria-expanded', String(expanded))
	}

	close = () => {
		if (mobile.matches) setExpanded(false)
	}
	toggle.hidden = false
	toggle.addEventListener('click', () => setExpanded(navigation.hidden))
	sidebar.addEventListener('keydown', event => {
		if (event.key !== 'Escape' || !mobile.matches || navigation.hidden) return
		event.preventDefault()
		setExpanded(false)
		toggle.focus({ preventScroll: true })
	})
	mobile.addEventListener('change', () => setExpanded(!mobile.matches))
	setExpanded(!mobile.matches)
}
