import type { Particle } from '@/types'

export const DEFAULT_URI = 'http://dialecte.dev/XML/DEFAULT'
export const EXT_URI = 'http://dialecte.dev/XML/DEV-EXT'

export const OTHER_THAN_DEFAULT: Particle = {
	kind: 'any',
	notNamespace: ['', DEFAULT_URI],
	processContents: 'lax',
}
