/** The look of the chart editor. A host sets the colours with the --gk-… properties on any element around it. The
 * defaults are made from the text colour the editor inherits, so they hold on a light and on a dark page: text has a
 * contrast of at least 4.5 to 1 and edges of at least 3 to 1 where that text itself is near black or near white. */
export const styles = `
.gk-editor{
--gk_text:var(--gk-text,currentColor);
--gk_muted:var(--gk-muted,color-mix(in srgb,currentColor 78%,transparent));
--gk_edge:var(--gk-edge,color-mix(in srgb,currentColor 58%,transparent));
--gk_line:var(--gk-line,color-mix(in srgb,currentColor 20%,transparent));
--gk_field:var(--gk-field,transparent);
--gk_hover:var(--gk-hover,color-mix(in srgb,currentColor 9%,transparent));
--gk_chosen:var(--gk-chosen,color-mix(in srgb,currentColor 12%,transparent));
--gk_accent:var(--gk-accent,#3b6fd4);
--gk_on-accent:var(--gk-on-accent,#fff);
--gk_focus:var(--gk-focus,color-mix(in srgb,currentColor 25%,#3b82f6));
--gk_danger:var(--gk-danger,color-mix(in srgb,currentColor 40%,#dc2626));
--gk_warning:var(--gk-warning,color-mix(in srgb,currentColor 45%,#d97706));
--gk_radius:var(--gk-radius,6px);
--gk_height:var(--gk-control-height,34px);
font:inherit;font-size:var(--gk-font-size,14px);line-height:1.45;text-align:left;min-width:0;color:var(--gk-text,inherit)}
.gk-editor *{box-sizing:border-box}
.gk-editor [hidden]{display:none!important}
.gk-editor :is(p,h3,h4,ul){margin:0;font-size:1em}
.gk-editor fieldset{min-width:0;border:0;padding:0;margin:0}
.gk-editor ul{list-style:none;padding:0}
.gk-editor .gk-note{color:var(--gk_muted);font-size:.93em}
.gk-editor .gk-stack{display:grid;grid-template-columns:minmax(0,1fr);gap:12px;align-content:start}
.gk-editor .gk-row{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.gk-editor .gk-apart{margin-left:auto}

.gk-editor :is(button,select,textarea,input){font:inherit;color:var(--gk_text);background-color:var(--gk_field);border:1px solid var(--gk_edge);border-radius:var(--gk_radius);height:var(--gk_height);min-width:0;max-width:100%;margin:0;padding:0 9px}
.gk-editor :is(select,textarea,input){display:block;width:100%}
.gk-editor textarea{height:auto;padding:7px 9px;resize:vertical}
.gk-editor select{appearance:none;padding-right:26px;text-overflow:ellipsis;background-image:linear-gradient(45deg,transparent 50%,var(--gk_text) 50%),linear-gradient(135deg,var(--gk_text) 50%,transparent 50%);background-position:calc(100% - 15px) 52%,calc(100% - 10px) 52%;background-size:5px 5px;background-repeat:no-repeat}
.gk-editor option{color:CanvasText;background:Canvas}
.gk-editor input[type=color]{padding:3px;cursor:pointer}
.gk-editor input[type=file]{height:auto;padding:5px}
.gk-editor input[type=file]::file-selector-button{font:inherit;color:inherit;background:var(--gk_chosen);border:0;border-radius:calc(var(--gk_radius) - 2px);padding:3px 9px;margin-right:9px}
.gk-editor input[type=checkbox]{display:inline-block;padding:0;flex:none;width:16px;height:16px;margin:0;accent-color:var(--gk_accent)}
.gk-editor ::placeholder{color:inherit;opacity:.74}
.gk-editor button{display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:0 12px;background-color:transparent;font-weight:500;white-space:nowrap;cursor:pointer}
.gk-editor button:enabled:hover{background-color:var(--gk_hover)}
.gk-editor .gk-main,.gk-editor .gk-main:enabled:hover{color:var(--gk_on-accent);background-color:var(--gk_accent);border-color:var(--gk_accent);font-weight:600}
.gk-editor .gk-main:enabled:hover{filter:brightness(1.1)}
.gk-editor .gk-danger{color:var(--gk_danger);border-color:var(--gk_danger)}
.gk-editor :is(button,input,select,textarea):disabled{opacity:.5;cursor:default}
.gk-editor :is(button,input,select,textarea,[tabindex]):focus-visible{outline:2px solid var(--gk_focus);outline-offset:2px}

.gk-editor .gk-section{display:grid;grid-template-columns:minmax(0,1fr);gap:9px}
.gk-editor .gk-section>:is(h3,h4){font-weight:600;line-height:1.3}
.gk-editor .gk-section .gk-section>h4{font-weight:500;color:var(--gk_muted)}
.gk-editor .gk-stack>.gk-section+.gk-section{border-top:1px solid var(--gk_line);padding-top:12px}
.gk-editor .gk-fields{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,8.3rem),1fr));column-gap:10px}
.gk-editor .gk-field{display:grid;grid-template-rows:auto auto auto;min-width:0}
.gk-editor .gk-fields>.gk-field{grid-row:span 3;grid-template-rows:subgrid;row-gap:0;margin-bottom:9px}
.gk-editor .gk-field>label{align-self:end;font-size:.93em;line-height:1.3;padding-bottom:4px;overflow-wrap:anywhere}
.gk-editor .gk-field>p{grid-row:3;font-size:.93em;line-height:1.35;padding-top:4px;color:var(--gk_danger)}
.gk-editor .gk-field [aria-invalid=true]{border-color:var(--gk_danger);border-width:2px}
.gk-editor .gk-wide{grid-column:1/-1}
.gk-editor .gk-check>span{grid-row:2;display:flex;align-items:center;gap:7px;min-height:var(--gk_height)}
.gk-editor .gk-check label{line-height:1.3}
.gk-editor .gk-check label,.gk-editor input[type=checkbox]{cursor:pointer}

.gk-editor .gk-rows{display:grid;gap:6px}
.gk-editor .gk-rows>li{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.4fr) auto;gap:8px;align-items:start}
.gk-editor .gk-items{display:grid;gap:2px;max-height:216px;overflow:auto;border:1px solid var(--gk_edge);border-radius:var(--gk_radius);padding:3px}
.gk-editor .gk-items button{width:100%;justify-content:flex-start;border-color:transparent;font-weight:400;gap:8px;padding:0 8px;height:30px;outline-offset:-2px}
.gk-editor .gk-items button[aria-current=true]{background-color:var(--gk_chosen);font-weight:600;box-shadow:inset 3px 0 var(--gk_accent)}
.gk-editor .gk-items button>span{overflow:hidden;text-overflow:ellipsis}
.gk-editor .gk-items small{margin-left:auto;flex:none;font-size:.9em;font-weight:400;color:var(--gk_muted)}
.gk-editor .gk-swatch{flex:none;width:14px;height:14px;border-radius:3px;border:1px solid var(--gk_edge)}
.gk-editor .gk-item{display:grid;grid-template-columns:minmax(0,1fr);gap:12px;padding-left:10px;border-left:3px solid var(--gk_line)}

.gk-editor .gk-tabs{display:flex;flex-wrap:wrap;border-bottom:1px solid var(--gk_edge)}
.gk-editor .gk-tabs button{flex:1 0 auto;padding:0 6px;gap:4px;border:0;border-bottom:3px solid transparent;border-radius:var(--gk_radius) var(--gk_radius) 0 0;font-weight:500;outline-offset:-2px}
.gk-editor .gk-tabs button[aria-selected=true]{border-bottom-color:var(--gk_accent);background-color:var(--gk_chosen);font-weight:600}
.gk-editor .gk-count{min-width:18px;padding:0 5px;border-radius:9px;font-size:.86em;line-height:18px;text-align:center;border:1px solid var(--gk_edge)}

.gk-editor .gk-table{overflow:auto;max-height:22rem;border:1px solid var(--gk_edge);border-radius:var(--gk_radius)}
.gk-editor table{font-size:.93em;text-align:left;width:100%;border-collapse:collapse}
.gk-editor caption{text-align:left;padding:6px 8px;color:var(--gk_muted)}
.gk-editor :is(th,td){padding:4px 8px;border-bottom:1px solid var(--gk_line);font-weight:400}
.gk-editor thead th{font-weight:600}
.gk-editor [role=alert]:not(:empty),.gk-editor .gk-notice{border-left:4px solid var(--gk_warning);padding:2px 0 2px 10px}
.gk-editor .gk-field [role=alert]:not(:empty){border:0;padding:4px 0 0}
.gk-editor .gk-findings{display:grid;gap:8px}
.gk-editor .gk-findings>li{display:grid;gap:6px;justify-items:start;border-left:4px solid var(--gk_edge);padding:2px 0 2px 10px}
.gk-editor .gk-findings>li[data-level=problem]{border-color:var(--gk_danger)}
.gk-editor .gk-files>li{display:grid;grid-template-columns:6.6rem minmax(0,1fr);gap:4px 12px;align-items:center}
.gk-editor .gk-files{display:grid;gap:9px}

.gk-editor .gk-kinds{display:grid;grid-template-columns:repeat(auto-fill,minmax(9.5rem,1fr));gap:9px}
.gk-editor .gk-kinds button{display:flex;flex-direction:column;align-items:stretch;justify-content:flex-start;gap:6px;padding:8px;text-align:left;font-weight:400;height:auto;white-space:normal}
.gk-editor .gk-kinds img{display:block;width:100%;height:6.5rem;object-fit:contain;background:#fff;border-radius:3px}

.gk-root{container:gk-editor/inline-size;width:100%;isolation:isolate}
.gk-root .gk-frame{display:flex;flex-direction:column;gap:12px}
.gk-root .gk-view{display:contents}
.gk-root .gk-picture{margin:0;background:#fff;border:1px solid var(--gk_edge);border-radius:var(--gk_radius);overflow:hidden}
.gk-root .gk-picture img{display:block;width:100%;max-height:min(38vh,320px);object-fit:contain;background:#fff}
.gk-root .gk-facts{display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px}
.gk-root .gk-found{height:auto;min-height:28px;padding:2px 10px;white-space:normal;text-align:left;font-weight:500}
.gk-root .gk-found[data-level=problem]{border-color:var(--gk_danger);color:var(--gk_danger)}
.gk-root .gk-settings{min-width:0;container:gk-settings/inline-size}
@media (min-height:480px){.gk-root .gk-picture{position:sticky;top:var(--gk-sticky-top,0px);z-index:2}}
.gk-root .gk-settings :is(input,select,textarea,button){scroll-margin:calc(min(38vh,320px) + 24px) 0 24px}
@container gk-editor (min-width:680px){
.gk-root .gk-frame:not(.gk-start){display:grid;grid-template-columns:minmax(0,1.25fr) minmax(300px,1fr);gap:20px;align-items:start}
.gk-root .gk-frame:not(.gk-start)>.gk-view{display:grid;grid-template-columns:minmax(0,1fr);gap:10px;position:sticky;top:var(--gk-sticky-top,0px)}
.gk-root .gk-frame:not(.gk-start) .gk-picture{position:static}
.gk-root .gk-picture img{max-height:min(56vh,620px)}
.gk-root .gk-settings :is(input,select,textarea,button){scroll-margin:24px 0}
}
@container gk-editor (min-width:980px){.gk-root .gk-frame:not(.gk-start){grid-template-columns:minmax(0,1fr) minmax(0,430px)}}
@container gk-editor (max-width:420px){.gk-root .gk-row{gap:6px}.gk-root .gk-row button{padding:0 8px}}
@container gk-settings (max-width:385px){.gk-root .gk-tabs{display:grid;grid-template-columns:repeat(4,auto)}.gk-root .gk-tabs:has(>:last-child:nth-child(5)){grid-template-columns:repeat(3,auto)}.gk-root .gk-row{gap:6px}.gk-root .gk-row button{padding:0 8px}}
@media (forced-colors:active){.gk-editor .gk-tabs button[aria-selected=true],.gk-editor .gk-items button[aria-current=true]{outline:2px solid Highlight;outline-offset:-2px}.gk-editor .gk-swatch{forced-color-adjust:none}}
`
