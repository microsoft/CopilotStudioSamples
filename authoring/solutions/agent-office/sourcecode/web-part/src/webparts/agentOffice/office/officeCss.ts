// Office styles. Every selector is scoped to .bo so it does not clash with the SharePoint page.
export const FONTS_HREF = 'https://fonts.googleapis.com/css2?family=Pixelify+Sans:wght@400;600;700&family=Atkinson+Hyperlegible:wght@400;700&family=IBM+Plex+Mono:wght@400;500&display=swap';

export const OFFICE_CSS = `
.bo{
  color-scheme: dark;
  --bg:#171530; --panel:#221f3f; --panel2:#2c2850; --line:#403b6e; --shadow:#0b0a1d;
  --text:#f1ebdc; --muted:#aaa4cc; --gold:#ffcb52; --gold-ink:#2a1d05;
  --work:#63d68e; --approval:#ffb23e; --chat:#66b8ff; --error:#ff6f6f; --idle:#9d98c0;
  --display:'Pixelify Sans', ui-monospace, 'Courier New', monospace;
  --body:'Atkinson Hyperlegible', system-ui, -apple-system, 'Segoe UI', sans-serif;
  --mono:'IBM Plex Mono', ui-monospace, Menlo, Consolas, monospace;
  background:var(--bg); color:var(--text); font-family:var(--body); font-size:15px; line-height:1.5;
  border-radius:4px;
}
.bo *,.bo *::before,.bo *::after{box-sizing:border-box;}
.bo [hidden]{display:none!important;}
.bo .wrap{max-width:1400px;margin:0 auto;padding-inline:16px;padding-block:18px 28px;display:grid;gap:18px;}
.bo h1,.bo h2,.bo h3{font-family:var(--display);font-weight:600;margin:0;text-wrap:balance;letter-spacing:.01em;color:var(--text);}
.bo h1{font-size:clamp(22px,3vw,30px);line-height:1.1;}
.bo h2{font-size:18px;}
.bo h3{font-size:16px;}
.bo p{margin:0;}
.bo button{font:inherit;color:inherit;}
.bo a{color:inherit;}
.bo :focus-visible{outline:2px dashed var(--gold);outline-offset:3px;}
.bo .px{background:var(--panel);box-shadow:0 0 0 2px var(--line),4px 4px 0 2px var(--shadow);}
.bo .label{font-family:var(--display);font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:var(--muted);}
.bo .mono{font-family:var(--mono);font-size:12.5px;word-break:break-all;}
.bo .btn{font-family:var(--display);font-size:15px;font-weight:600;background:var(--gold);color:var(--gold-ink);border:0;padding:8px 14px;cursor:pointer;box-shadow:inset -3px -3px 0 rgba(0,0,0,.22),0 0 0 2px #120f28;text-decoration:none;display:inline-flex;align-items:center;gap:8px;line-height:1.2;border-radius:0;}
.bo .btn:hover{filter:brightness(1.07);}
.bo .btn:active{transform:translate(1px,1px);box-shadow:inset 3px 3px 0 rgba(0,0,0,.22),0 0 0 2px #120f28;}
.bo .btn.ghost{background:var(--panel2);color:var(--text);}
.bo .btn.danger{background:#5a2233;color:#ffd6dc;}
.bo .btn.sm{font-size:13px;padding:5px 10px;}
.bo .btn[disabled]{opacity:.45;cursor:not-allowed;}
.bo .hud{display:flex;flex-wrap:wrap;gap:14px 24px;align-items:center;justify-content:space-between;}
.bo .brand{display:flex;gap:14px;align-items:center;min-width:0;}
.bo .logo{width:38px;height:30px;flex:none;background:#262a3a;box-shadow:0 0 0 2px var(--line);position:relative;}
.bo .logo::before{content:'';position:absolute;inset:4px 4px 8px;background:var(--work);box-shadow:inset 0 3px 0 #2f7a4f;}
.bo .logo::after{content:'';position:absolute;left:14px;bottom:-6px;width:10px;height:4px;background:var(--line);}
.bo .sub{color:var(--muted);font-size:13.5px;}
.bo .sub b{color:var(--work);font-weight:700;}
.bo .hud-right{display:flex;flex-wrap:wrap;gap:12px;align-items:center;}
.bo .stats{display:flex;flex-wrap:wrap;gap:8px;}
.bo .pill{--c:var(--idle);display:inline-flex;align-items:center;gap:7px;padding:4px 10px;font-family:var(--display);font-size:13.5px;background:color-mix(in srgb,var(--c) 16%,transparent);color:var(--c);box-shadow:0 0 0 2px color-mix(in srgb,var(--c) 50%,transparent);border:0;cursor:default;white-space:nowrap;}
.bo button.pill{cursor:pointer;}
.bo .pill::before{content:'';width:8px;height:8px;background:var(--c);flex:none;}
.bo .pill b{font-variant-numeric:tabular-nums;color:var(--text);font-weight:700;}
.bo .s-work{--c:var(--work);} .bo .s-approval{--c:var(--approval);} .bo .s-chat{--c:var(--chat);} .bo .s-error{--c:var(--error);} .bo .s-idle{--c:var(--idle);}
.bo .live-dot{display:inline-block;width:8px;height:8px;background:var(--work);margin-right:6px;animation:bo-blink 1.4s steps(2) infinite;}
@keyframes bo-blink{50%{opacity:.25;}}
.bo .attn{padding:12px 14px;display:flex;flex-wrap:wrap;gap:10px 14px;align-items:center;}
.bo .attn-empty{color:var(--muted);font-size:14px;}
.bo .attn-item{display:flex;align-items:center;gap:10px;background:color-mix(in srgb,var(--c) 12%,var(--panel2));border:0;box-shadow:0 0 0 2px color-mix(in srgb,var(--c) 60%,transparent);padding:6px 12px 6px 6px;cursor:pointer;text-align:left;max-width:100%;min-width:0;}
.bo .attn-item .ic{width:24px;height:24px;flex:none;display:grid;place-items:center;background:var(--c);color:#1b1428;font-family:var(--display);font-weight:700;}
.bo .attn-item .t{display:grid;min-width:0;line-height:1.25;}
.bo .attn-item .t strong{font-family:var(--display);font-weight:600;font-size:14px;}
.bo .attn-item .t span{font-size:13px;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:46ch;}
.bo .banner{padding:10px 14px;background:#3a1f2a;box-shadow:0 0 0 2px #7a3346;font-size:14px;color:#ffd6dc;}
.bo .main{display:grid;grid-template-columns:minmax(0,1fr) 350px;gap:22px;align-items:start;}
.bo.narrow .main{grid-template-columns:minmax(0,1fr);}
.bo .left{display:grid;gap:18px;min-width:0;}
.bo .stage{position:relative;width:100%;aspect-ratio:384/240;max-width:100%;background:#0e0d1f;box-shadow:0 0 0 3px var(--line),6px 6px 0 3px var(--shadow);overflow:hidden;}
.bo .stage canvas{position:absolute;inset:0;width:100%;height:100%;image-rendering:pixelated;image-rendering:crisp-edges;display:block;}
.bo .overlay{position:absolute;inset:0;container-type:inline-size;--px:calc(100cqw / 384);pointer-events:none;}
.bo .actor{position:absolute;width:0;height:0;}
.bo .actor .hit{position:absolute;left:calc(var(--px) * -10);top:calc(var(--px) * -5);width:calc(var(--px) * 20);height:calc(var(--px) * 30);pointer-events:auto;background:transparent;border:0;padding:0;cursor:pointer;}
.bo .bubble{--b-bg:#f4f1e6;--b-fg:#1f1c33;--b-edge:#1f1c33;position:absolute;left:0;bottom:calc(var(--px) * 4);transform:translateX(-50%);display:flex;align-items:center;gap:.35em;max-width:calc(var(--px) * 62);padding:.22em .45em;font:600 clamp(9px,calc(var(--px) * 5.2),12.5px)/1.15 var(--display);background:var(--b-bg);color:var(--b-fg);box-shadow:0 0 0 2px var(--b-edge);white-space:nowrap;}
.bo .bubble::after{content:'';position:absolute;left:50%;top:calc(100% + 2px);width:6px;height:4px;margin-left:-3px;background:var(--b-edge);clip-path:polygon(0 0,100% 0,50% 100%);}
.bo .bubble .ic{flex:none;font-weight:700;}
.bo .bubble .txt{overflow:hidden;text-overflow:ellipsis;min-width:0;}
.bo .bubble[data-s="waiting_approval"]{--b-bg:#ffcb52;--b-fg:#2a1d05;--b-edge:#6b4a0c;animation:bo-hop 1.1s steps(2) infinite;}
.bo .bubble[data-s="waiting_chat"]{--b-bg:#8ccbff;--b-fg:#0b2440;--b-edge:#1d4f80;animation:bo-hop 1.1s steps(2) infinite;}
.bo .bubble[data-s="error"]{--b-bg:#ff8080;--b-fg:#3a0a0a;--b-edge:#7a1f1f;}
.bo .bubble[data-s="idle"]{--b-bg:rgba(28,26,54,.85);--b-fg:#cfcae8;--b-edge:#4a4578;}
.bo .bubble[data-s="idle"] .txt{display:none;}
@keyframes bo-hop{0%,100%{transform:translateX(-50%) translateY(0);}50%{transform:translateX(-50%) translateY(-3px);}}
.bo .tag{position:absolute;left:0;top:calc(var(--px) * var(--tagY,25));transform:translateX(-50%);font:600 clamp(9px,calc(var(--px) * 4.6),12px)/1 var(--display);color:#fff;background:rgba(16,14,38,.82);padding:.18em .42em;white-space:nowrap;display:flex;align-items:center;gap:.3em;}
.bo .tag .lv{width:.5em;height:.5em;background:var(--work);display:inline-block;}
.bo .actor.sel .tag{background:var(--gold);color:var(--gold-ink);}
.bo .free{position:absolute;transform:translate(-50%,-50%);pointer-events:auto;font:600 clamp(9px,calc(var(--px) * 4.6),12px)/1 var(--display);background:rgba(20,18,44,.72);color:#cfcae8;border:1px dashed #6b66a0;padding:.35em .6em;cursor:pointer;white-space:nowrap;}
.bo .free:hover{color:var(--gold);border-color:var(--gold);}
.bo .zone{position:absolute;transform:translateX(-50%);font:600 clamp(8px,calc(var(--px) * 4.2),11px)/1 var(--display);color:rgba(255,255,255,.6);letter-spacing:.1em;text-transform:uppercase;white-space:nowrap;}
@container (max-width:600px){.bo .bubble .txt{display:none;} .bo .free span{display:none;}}
.bo .stage-note{font-size:13px;color:var(--muted);margin-top:-6px;}
.bo .feed{padding:14px 16px;display:grid;gap:10px;}
.bo .feed ol{list-style:none;margin:0;padding:0;display:grid;gap:2px;max-height:260px;overflow:auto;}
.bo .feed li{display:grid;grid-template-columns:auto auto minmax(0,1fr);gap:10px;align-items:baseline;padding:4px 0;border-bottom:1px solid #2f2b55;font-size:14px;}
.bo .feed time{font-family:var(--mono);font-size:12px;color:var(--muted);font-variant-numeric:tabular-nums;}
.bo .feed .who{font-family:var(--display);font-weight:600;color:var(--c);}
.bo .panel{padding:16px;display:grid;gap:16px;}
.bo .p-head{display:grid;grid-template-columns:auto minmax(0,1fr);gap:14px;align-items:center;}
.bo .portrait{width:60px;height:70px;image-rendering:pixelated;background:#2c2850;box-shadow:0 0 0 2px var(--line);}
.bo .p-head h2{font-size:22px;}
.bo .p-head .role{color:var(--muted);font-size:13.5px;line-height:1.35;}
.bo .p-head .pills{display:flex;flex-wrap:wrap;gap:8px;margin-top:6px;}
.bo .now p{font-size:16px;line-height:1.45;margin-top:4px;}
.bo dl.kv{display:grid;grid-template-columns:auto minmax(0,1fr);gap:4px 14px;margin:10px 0 0;font-size:13.5px;}
.bo dl.kv dt{color:var(--muted);}
.bo dl.kv dd{margin:0;min-width:0;overflow-wrap:anywhere;}
.bo .actions{display:flex;flex-wrap:wrap;gap:8px;}
.bo .hint{font-size:12.5px;color:var(--muted);line-height:1.4;}
.bo .timeline{list-style:none;margin:6px 0 0;padding:0;display:grid;gap:0;}
.bo .timeline li{--c:var(--work);display:grid;grid-template-columns:14px minmax(0,1fr) auto;gap:8px;align-items:start;font-size:13.5px;padding:5px 0;position:relative;}
.bo .timeline li::before{content:'';width:8px;height:8px;margin:5px 3px 0;background:var(--c);}
.bo .timeline li:not(:last-child)::after{content:'';position:absolute;left:6px;top:18px;bottom:-5px;width:2px;background:#3a3566;}
.bo .timeline time{font-family:var(--mono);font-size:11.5px;color:var(--muted);font-variant-numeric:tabular-nums;padding-top:2px;}
.bo .timeline li.last{font-weight:700;}
.bo .k-wait{--c:var(--approval)!important;} .bo .k-chat{--c:var(--chat)!important;} .bo .k-error{--c:var(--error)!important;} .bo .k-done{--c:var(--idle)!important;} .bo .k-user{--c:var(--gold)!important;}
.bo .conn{border-top:2px dashed #3a3566;padding-top:14px;display:grid;gap:10px;}
.bo .warn{color:var(--approval);}
.bo .drawer{position:fixed;inset:0;z-index:1000000;font-family:var(--body);}
.bo .scrim{position:absolute;inset:0;background:rgba(8,6,20,.62);}
.bo .sheet{position:absolute;top:0;right:0;bottom:0;width:min(660px,100%);background:var(--bg);box-shadow:-4px 0 0 var(--line);display:flex;flex-direction:column;}
.bo .sheet-head{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:14px 16px;border-bottom:2px solid var(--line);}
.bo .sheet-body{overflow:auto;padding:16px;display:grid;gap:26px;align-content:start;padding-bottom:28px;}
.bo .cfg-sec{display:grid;gap:12px;}
.bo .sec-head{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;}
.bo .acard{background:var(--panel);box-shadow:0 0 0 2px var(--line);padding:14px;display:grid;gap:12px;}
.bo .acard.flash{box-shadow:0 0 0 2px var(--gold);}
.bo .acard.is-live{box-shadow:0 0 0 2px color-mix(in srgb,var(--work) 70%,transparent);}
.bo .acard-head{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:12px;align-items:center;}
.bo .acard-head strong{font-family:var(--display);font-weight:600;font-size:17px;display:block;}
.bo .acard-head span{font-size:12.5px;color:var(--muted);}
.bo .mini{width:40px;height:47px;image-rendering:pixelated;background:#2c2850;}
.bo .grid2{display:grid;grid-template-columns:1fr 1fr;gap:10px;}
.bo .wide{grid-column:1/-1;}
.bo .fld{display:grid;gap:4px;min-width:0;}
.bo .fld>span{font-size:12.5px;color:var(--muted);}
.bo .fld small{font-size:11.5px;color:#8a84b0;}
.bo input,.bo select,.bo textarea{font:inherit;font-size:14px;background:#12112a;color:var(--text);border:2px solid var(--line);padding:7px 9px;border-radius:0;width:100%;min-width:0;}
.bo input:focus,.bo select:focus,.bo textarea:focus{border-color:var(--gold);outline:none;}
.bo textarea{font-family:var(--mono);font-size:12px;min-height:110px;resize:vertical;}
.bo .looks{display:grid;grid-template-columns:auto minmax(0,1fr);gap:8px 12px;align-items:center;}
.bo .looks>span{font-size:12.5px;color:var(--muted);}
.bo .sws{display:flex;flex-wrap:wrap;gap:6px;}
.bo .sw{width:24px;height:24px;background:var(--c);border:0;box-shadow:0 0 0 2px #120f28;cursor:pointer;padding:0;}
.bo .sw[aria-pressed="true"]{box-shadow:0 0 0 2px #120f28,0 0 0 4px var(--gold);}
.bo .check{display:flex;gap:10px;align-items:flex-start;font-size:14px;cursor:pointer;}
.bo .check input{width:auto;margin-top:4px;accent-color:var(--gold);}
.bo .row{display:flex;gap:8px;flex-wrap:wrap;align-items:center;}
.bo .msg{font-size:13px;}
.bo .saved{font-size:12.5px;color:var(--muted);}
@media (max-width:540px){.bo .grid2{grid-template-columns:1fr;}}
@media (prefers-reduced-motion: reduce){.bo .bubble,.bo .live-dot{animation:none!important;}}
`;
