/**
 * One stylesheet for the editor, the read-only view and the HTML file. Space between blocks is padding, because margins
 * collapse and would make page breaks depend on what happens to sit next to each other.
 */
export const DOC_CSS = `
.doc{font-family:Poppins,system-ui,sans-serif;font-size:11pt;line-height:1.55;color:#1b1226;text-align:left;white-space:pre-wrap;overflow-wrap:break-word;font-variant-ligatures:none;font-feature-settings:"liga" 0;font-kerning:none;letter-spacing:0;text-rendering:geometricPrecision;font-weight:400;tab-size:8}
.doc.ProseMirror{white-space:pre-wrap;outline:none}
.doc *{box-sizing:border-box;letter-spacing:inherit;text-wrap:wrap}
.doc p,.doc h1,.doc h2,.doc h3,.doc h4,.doc ul,.doc ol,.doc li,.doc blockquote,.doc figure,.doc table,.doc td,.doc th{margin:0;padding:0;border:0}
.doc p{padding-bottom:7pt}
.doc h1,.doc h2,.doc h3,.doc h4{font-weight:600;line-height:1.3;color:inherit}
.doc h1{font-size:20pt;padding:12pt 0 6pt}
.doc h2{font-size:15pt;padding:10pt 0 5pt}
.doc h3{font-size:12.5pt;padding:8pt 0 3pt}
.doc h4{font-size:11pt;padding:6pt 0 2pt}
.doc p[data-variant=title]{font-size:30pt;font-weight:700;line-height:1.18;padding-bottom:6pt}
.doc p[data-variant=subtitle]{font-size:14pt;line-height:1.4;color:#5f5570;padding-bottom:14pt}
.doc p[data-variant=lead]{font-size:13pt;line-height:1.55;padding-bottom:10pt}
.doc p[data-variant=caption]{font-size:9pt;line-height:1.45;color:#5f5570;padding-bottom:9pt}
.doc strong,.doc b{font-weight:700}
.doc em,.doc i{font-style:italic}
.doc a{color:#7100d6;text-decoration:underline;text-underline-offset:2px}
.doc code{font-family:"Space Grotesk",monospace;font-size:.94em;background-color:#f3eef9}
.doc ul,.doc ol{padding-left:20pt}
.doc ul{list-style:disc}.doc ul ul{list-style:circle}.doc ul ul ul{list-style:square}
.doc ol{list-style:decimal}.doc ol ol{list-style:lower-alpha}.doc ol ol ol{list-style:lower-roman}
.doc li>p{padding-bottom:3pt}
.doc>ul>li:last-child>p:last-child,.doc>ol>li:last-child>p:last-child{padding-bottom:8pt}
.doc blockquote{border-left:3px solid #7100d6;padding-left:12pt}
.doc hr{border:0;height:21pt;margin:0;padding:0;background:linear-gradient(#d0c6de,#d0c6de) 0 10pt/100% 1px no-repeat;color:inherit}
.doc figure{display:flex;padding:3pt 0 9pt;line-height:0}
.doc figure[data-align=center]{justify-content:center}.doc figure[data-align=right]{justify-content:flex-end}
.doc figure img{display:block;max-width:100%;height:auto;object-fit:contain}
.doc table{width:100%!important;min-width:0!important;border-collapse:collapse;table-layout:fixed;margin-bottom:10pt}
.doc td,.doc th{position:relative;vertical-align:top;text-align:left;padding:4.5pt 6.5pt;border:1px solid #d0c6de;font-weight:400}
.doc th{font-weight:600;background-color:#f6f0fd}
.doc td>:first-child,.doc th>:first-child{padding-top:0}
.doc td>:last-child,.doc th>:last-child{padding-bottom:0}
.doc table[data-look=lines]>tbody>tr>td,.doc table[data-look=lines]>tbody>tr>th{border-width:0 0 1px;padding-left:0}
.doc table[data-look=lines]>tbody>tr>th{background-color:transparent;border-bottom:1.5px solid #1b1226}
.doc table[data-look=none]>tbody>tr>td,.doc table[data-look=none]>tbody>tr>th{border-width:0;padding:0 14pt 0 0}
.doc table[data-look=none]>tbody>tr>th{background-color:transparent}
.doc td[data-fill],.doc th[data-fill]{padding:7pt 9pt!important}
.doc .doc-break{height:0;position:relative}
.doc .doc-gap{padding:0!important;margin:0;border:0!important;background:none!important;line-height:0;user-select:none;pointer-events:none}
.doc span.doc-gap{display:inline-block;width:100%;vertical-align:top}
.doc span.doc-gap[data-block]{display:block}
.doc tr.doc-gap>td{padding:0!important;border:0!important;background:none!important;outline:0!important}
`

/** Things only the editor shows. */
export const EDITOR_CSS = `
.doc-measuring .doc-gap{display:none!important}
.doc-editor .doc-break::before{content:"";position:absolute;left:0;right:0;top:0;border-top:1px dashed #b3a3c9}
.doc-editor .doc-break::after{content:"Page break";position:absolute;left:50%;top:0;transform:translate(-50%,-50%);background:#fff;color:#5f5570;font:500 11px/1 Poppins,sans-serif;padding:3px 8px;border:1px solid #d0c6de;border-radius:99px;white-space:nowrap}
.doc-editor .doc-break.ProseMirror-selectednode::after{border-color:#7100d6;color:#4b00a8;background:#f2e6ff}
.doc-editor .doc hr.ProseMirror-selectednode{outline:2px solid #7100d6;outline-offset:-4px}
.doc-editor .doc figure .frame{position:relative;display:block;max-width:100%;line-height:0}
.doc-editor .doc figure .frame img{width:100%}
.doc-editor .doc figure.ProseMirror-selectednode .frame{outline:2px solid #7100d6;outline-offset:2px}
.doc-editor .doc figure .grip{display:none;position:absolute;width:14px;height:14px;border-radius:50%;background:#fff;border:2px solid #7100d6;bottom:-7px;touch-action:none}
.doc-editor .doc figure .grip[data-side=right]{right:-7px;cursor:nwse-resize}.doc-editor .doc figure .grip[data-side=left]{left:-7px;cursor:nesw-resize}
.doc-editor .doc figure.ProseMirror-selectednode .grip{display:block}
.doc-editor .doc figure .lost{display:grid;place-items:center;background:#f8f5fc;border:1px dashed #d0c6de;color:#5f5570;font:12px/1.4 Poppins,sans-serif;min-height:80px;padding:12px;text-align:center}
.doc-editor .doc .selectedCell::after{content:"";position:absolute;inset:0;background:rgb(113 0 214/.12);pointer-events:none}
.doc-editor .doc .column-resize-handle{position:absolute;right:-2px;top:0;bottom:0;width:4px;background:#7100d6;pointer-events:none;z-index:2}
.doc-editor .doc.resize-cursor{cursor:col-resize}
.doc-editor .doc table[data-look=none]>tbody>tr>td:not([data-fill]){outline:1px dashed #e8e2f0;outline-offset:-1px}
.doc-editor .doc[data-empty=true]>p:first-child::before{content:"Start writing, or pick a style above";color:#7c718e;float:left;height:0;pointer-events:none}
.doc-editor .ProseMirror-gapcursor{display:none;pointer-events:none;position:absolute}
.doc-editor .ProseMirror-gapcursor::after{content:"";display:block;position:absolute;top:-2px;width:20px;border-top:1px solid #1b1226}
.doc-editor .ProseMirror-focused .ProseMirror-gapcursor{display:block}
`
