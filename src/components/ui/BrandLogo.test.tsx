import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { BrandLogo } from '#/components/ui/BrandLogo'

describe('BrandLogo', () => {
  it('announces the brand once when both theme assets are in the document', () => {
    const markup = renderToStaticMarkup(<BrandLogo className="size-9" />)

    expect(markup).toContain('src="/Logo-Black.png"')
    expect(markup).toContain('src="/Logo-White.png"')
    expect(markup.match(/alt="Trackly logo"/g)).toHaveLength(1)
    expect(markup).toContain('alt=""')
    expect(markup).toContain('aria-hidden="true"')
  })
})
