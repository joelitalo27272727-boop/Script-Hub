'use strict';
const $ = (s) => document.querySelector(s);
const state = { user:null, scripts:[], selected:null, cover:null, toastTimer:null };
const form = $('#publish-form'), titleInput=$('#title'), codeInput=$('#code'), coverInput=$('#cover');
const esc = (s='') => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function toast(message){const el=$('#toast');el.textContent=message;el.classList.add('show');clearTimeout(state.toastTimer);state.toastTimer=setTimeout(()=>el.classList.remove('show'),2800)}
async function api(url,options={}){const res=await fetch(url,{credentials:'same-origin',...options});let data={};try{data=await res.json()}catch{}if(!res.ok)throw new Error(data.error||'Não foi possível concluir a ação.');return data}
function renderAccount(){const root=$('#account-area');if(state.user){root.innerHTML='<div class="user-chip">'+(state.user.avatar?'<img src="'+esc(state.user.avatar)+'" alt="">':'')+'<span>'+esc(state.user.name)+'</span><button class="logout-btn" id="logout">Sair</button></div>';$('#logout').addEventListener('click',logout)}else{root.innerHTML='<div class="login-options"><a class="google-btn" href="/auth/google"><span class="google-g">G</span> Google</a><a class="discord-btn" href="/auth/discord">Discord</a></div>'}}
async function loadMe(){try{const data=await api('/api/me');state.user=data.user;renderAccount();if(!data.googleConfigured&&!data.discordConfigured)$('#publish-button').title='Configure Google ou Discord para publicar';}catch{renderAccount()}}
async function loadScripts(){const q=$('#search').value.trim();try{state.scripts=await api('/api/scripts'+(q?'?q='+encodeURIComponent(q):''));renderScripts()}catch{$('#scripts-grid').innerHTML='<div class="empty-state"><h3>Não foi possível carregar</h3><p>Tente atualizar a página.</p></div>'}}
function renderScripts(){const grid=$('#scripts-grid');$('#script-count').textContent=state.scripts.length;if(!state.scripts.length){grid.innerHTML='<div class="empty-state"><span class="empty-symbol">⌘</span><h3>Nenhum script por aqui ainda</h3><p>Seja a primeira pessoa a compartilhar uma criação.</p></div>';return}grid.innerHTML=state.scripts.map(s=>'<article class="script-card"><div class="script-cover">'+(s.cover?'<img src="'+esc(s.cover)+'" alt="Capa de '+esc(s.title)+'" loading="lazy">':'<div class="cover-placeholder">S✳</div>')+'</div><div class="script-info"><h3 title="'+esc(s.title)+'">'+esc(s.title)+'</h3><div class="script-meta"><span>por '+esc(s.author||'Comunidade')+'</span><span>'+new Date(s.created_at).toLocaleDateString('pt-BR')+'</span></div><div class="script-actions"><button data-open="'+esc(s.id)+'">Ver script ↗</button><button data-copy="'+esc(s.id)+'">Copiar</button></div></div></article>').join('');grid.querySelectorAll('[data-open]').forEach(b=>b.addEventListener('click',()=>openScript(b.dataset.open)));grid.querySelectorAll('[data-copy]').forEach(b=>b.addEventListener('click',()=>copyScript(b.dataset.copy)))}
async function openScript(id){try{const s=await api('/api/scripts/'+encodeURIComponent(id));state.selected=s;$('#dialog-title').textContent=s.title;$('#dialog-author').textContent='Publicado por '+s.author;$('#dialog-code').textContent=s.code;$('#dialog-delete').hidden=!state.user||state.user.id!==s.user_id;$('#script-dialog').showModal()}catch(e){toast(e.message)}}
async function copyScript(id){try{const s=await api('/api/scripts/'+encodeURIComponent(id));await navigator.clipboard.writeText(s.code);toast('Código copiado!')}catch(e){if(e.name==='NotAllowedError')toast('Permita o acesso à área de transferência.');else toast(e.message)}}
async function logout(){try{await api('/auth/logout',{method:'POST'});state.user=null;renderAccount();toast('Você saiu da sua conta.')}catch(e){toast(e.message)}}
function resetCover(){state.cover=null;coverInput.value='';$('#cover-preview').hidden=true;$('#cover-preview').removeAttribute('src');$('#remove-cover').hidden=true;$('#upload-title').textContent='Arraste uma imagem ou clique para escolher'}
coverInput.addEventListener('change',()=>{const file=coverInput.files?.[0];if(!file)return;if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>4*1024*1024){resetCover();toast('Escolha JPG, PNG ou WEBP de até 4 MB.');return}const img=new Image(),url=URL.createObjectURL(file);img.onload=()=>{if(img.width*img.height>25000000){URL.revokeObjectURL(url);resetCover();toast('A imagem tem resolução muito alta.');return}state.cover=file;$('#cover-preview').src=url;$('#cover-preview').hidden=false;$('#remove-cover').hidden=false;$('#upload-title').textContent=file.name};img.onerror=()=>{URL.revokeObjectURL(url);resetCover();toast('Arquivo de imagem inválido.')};img.src=url});
$('#remove-cover').addEventListener('click',e=>{e.preventDefault();e.stopPropagation();resetCover()});
$('#remove-cover').addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();resetCover()}});
codeInput.addEventListener('input',()=>$('#char-count').textContent=codeInput.value.length.toLocaleString('pt-BR')+' / 100.000');
form.addEventListener('submit',async e=>{e.preventDefault();if(!state.user){toast('Entre com Google antes de publicar.');return}const btn=$('#publish-button'),msg=$('#form-message');msg.textContent='';msg.classList.remove('error');btn.disabled=true;btn.textContent='Enviando...';try{const fd=new FormData();fd.append('title',titleInput.value);fd.append('code',codeInput.value);if(state.cover)fd.append('cover',state.cover);await api('/api/scripts',{method:'POST',body:fd});form.reset();resetCover();$('#char-count').textContent='0 / 100.000';msg.textContent='Script publicado com sucesso!';toast('Seu script já está na biblioteca.');await loadScripts()}catch(err){msg.textContent=err.message;msg.classList.add('error')}finally{btn.disabled=false;btn.innerHTML='Publicar script <span>↗</span>'}});
let searchTimer;$('#search').addEventListener('input',()=>{clearTimeout(searchTimer);searchTimer=setTimeout(loadScripts,220)});
$('#dialog-close').addEventListener('click',()=>$('#script-dialog').close());
$('#script-dialog').addEventListener('click',e=>{if(e.target===$('#script-dialog'))$('#script-dialog').close()});
$('#dialog-copy').addEventListener('click',async()=>{if(!state.selected)return;try{await navigator.clipboard.writeText(state.selected.code);toast('Código copiado!')}catch{toast('Não foi possível copiar automaticamente.')}});

function downloadSelected(ext){
  if(!state.selected)return;
  const safe=state.selected.title.normalize('NFKD').replace(/[^a-zA-Z0-9_-]+/g,'-').replace(/^-+|-+$/g,'').slice(0,48)||'script';
  const blob=new Blob([state.selected.code],{type:'text/plain;charset=utf-8'});
  const url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download=safe+'.'+ext;document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url);
  toast('Download iniciado: '+safe+'.'+ext);
}
$('#dialog-download-lua').addEventListener('click',()=>downloadSelected('lua'));
$('#dialog-download-txt').addEventListener('click',()=>downloadSelected('txt'));

$('#dialog-delete').addEventListener('click',async()=>{if(!state.selected||!confirm('Excluir este script permanentemente?'))return;try{await api('/api/scripts/'+encodeURIComponent(state.selected.id),{method:'DELETE'});$('#script-dialog').close();toast('Publicação excluída.');loadScripts()}catch(e){toast(e.message)}});

const luauForm=$('#luau-check-form');
if(luauForm)luauForm.addEventListener('submit',async e=>{
  e.preventDefault();
  if(!state.user){toast('Entre com Google ou Discord para usar o analisador.');return}
  const button=$('#luau-check-button'),message=$('#luau-check-message'),output=$('#luau-check-results');
  const code=$('#luau-check-code').value;
  message.textContent='';message.classList.remove('error');
  button.disabled=true;button.textContent='Analisando...';
  try{
    const data=await api('/api/tools/luau-check',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code})});
    $('#luau-quota').textContent=data.remaining+' de 3 análises restantes nesta janela de 24 horas. Limite reinicia em '+new Date(data.resetAt).toLocaleString('pt-BR')+'.';
    if(!data.diagnostics.length){
      output.innerHTML='<div class="luau-result-success"><span>✓</span><h3>Nenhum padrão sinalizado.</h3><p>Isso não garante que o script esteja correto ou seguro. Teste sempre em ambiente controlado.</p></div>';
    }else{
      output.innerHTML='<div class="luau-result-head"><span>'+data.diagnostics.length+' apontamento(s)</span><small>Os apontamentos são heurísticos e podem exigir revisão manual.</small></div><div class="luau-diagnostics">'+data.diagnostics.map(d=>'<article class="luau-diagnostic '+(d.severity==='warning'?'is-warning':'is-info')+'"><span class="diagnostic-line">L'+d.line+'</span><span>'+esc(d.message)+'</span></article>').join('')+'</div>';
    }
    message.textContent=data.note;
  }catch(err){
    message.textContent=err.message;message.classList.add('error');
    if(/3 análises/.test(err.message))$('#luau-quota').textContent='Limite de 3 análises atingido. Aguarde a renovação da janela de 24 horas.';
  }finally{button.disabled=false;button.innerHTML='Analisar código <span>↗</span>'}
});

$('#year').textContent=new Date().getFullYear();
const params=new URLSearchParams(location.search);if(params.get('auth')==='setup')toast('Login Google ainda precisa ser configurado pelo administrador.');if(params.get('auth')==='discord-setup')toast('Login Discord ainda precisa ser configurado pelo administrador.');if(params.get('auth')==='failed')toast('Não foi possível entrar com Google.');if(params.get('login')==='success')toast('Login realizado com sucesso!');if(location.search)history.replaceState({},'',location.pathname);
loadMe();loadScripts();
