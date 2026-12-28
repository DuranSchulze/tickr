import { createContext, useContext } from 'react'

const OverlayPortalContainerContext = createContext<HTMLElement | null>(null)

function useOverlayPortalContainer() {
  return useContext(OverlayPortalContainerContext)
}

export { OverlayPortalContainerContext, useOverlayPortalContainer }
