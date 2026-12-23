/** The frame and the buttons that every part of the chart editor shares. */
import type { ReactNode } from 'react'

const styles = `
.gk-editor{font:inherit;font-size:14px;line-height:1.45;text-align:left;min-width:0;color:inherit}
.gk-editor *{box-sizing:border-box}
.gk-editor .gk-kinds{display:grid;grid-template-columns:repeat(auto-fill,minmax(9.5rem,1fr));gap:.6rem;margin:.6rem 0}
.gk-editor .gk-kinds button{display:flex;flex-direction:column;gap:.4rem;padding:.5rem;text-align:left;font-weight:400;height:auto}
.gk-editor .gk-kinds img{width:100%;height:6.5rem;object-fit:contain;background:#fff;border-radius:3px}
.gk-editor .gk-row{display:flex;flex-wrap:wrap;align-items:end;gap:.55rem;margin:.6rem 0}
.gk-editor label{display:grid;flex:1 1 8rem;gap:.24rem;font-size:.88em;min-width:0}
.gk-editor :is(input,select,textarea,button){color:inherit;background:transparent;font:inherit;border:1px solid currentColor;border-color:color-mix(in srgb,currentColor 32%,transparent);border-radius:.4rem;padding:.42rem .55rem;max-width:100%;min-width:0}
.gk-editor :is(textarea,select,input:not([type=checkbox])){width:100%}
.gk-editor :is(option,input[type=color]){color:CanvasText;background:Canvas}
.gk-editor input[type=color]{padding:.15rem;height:2.35rem}
.gk-editor button,.gk-editor summary{cursor:pointer;font-weight:600}
.gk-editor button:disabled{opacity:.5;cursor:default}
.gk-editor button:enabled:hover{background:color-mix(in srgb,currentColor 9%,transparent)}
.gk-editor details{padding:.55rem 0;border-top:1px solid color-mix(in srgb,currentColor 18%,transparent)}
.gk-editor img{display:block;width:100%;max-height:42vh;object-fit:contain;background:white}
.gk-editor table{font-size:inherit;text-align:left;width:100%;border-collapse:collapse}
.gk-editor th,.gk-editor td{padding:.25rem;border-bottom:1px solid color-mix(in srgb,currentColor 15%,transparent)}
.gk-editor [role=alert]{border-left:.25rem solid #d58337;padding-left:.7rem}
`
export function Surface({ children }: { children: ReactNode }) {
  return (
    <div className="gk-editor">
      <style>{styles}</style>
      {children}
    </div>
  )
}

export function Button({ children, action, disabled }: { children: ReactNode; action: () => void; disabled?: boolean }) {
  return (
    <button type="button" disabled={disabled} onClick={action}>
      {children}
    </button>
  )
}
