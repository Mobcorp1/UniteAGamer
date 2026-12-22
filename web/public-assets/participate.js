(() => {
  'use strict';
  const portal=document.querySelector('#portal'), notice=document.querySelector('#notice');
  const params=new URLSearchParams(location.search);
  const access=location.hash.match(/^#access=([a-f0-9]{64})$/)?.[1];
  if(access)history.replaceState(null,'','/involved/#choose');
  let catalog,session,busy=false;
  const node=(tag,text,attrs={})=>{
    const el=document.createElement(tag);
    if(text)el.textContent=text;
    for(const [name,value] of Object.entries(attrs))el.setAttribute(name,value);
    return el;
  };
  const tell=(text,error=false)=>{
    notice.textContent=text;
    notice.classList.toggle('error',error);
    if(text)notice.focus();
  };
  async function api(action,data) {
    const result=await fetch('/api/beta/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),cache:'no-store'});
    const response=await result.json();
    if(!result.ok||!response.ok)throw Error(response.message||'Please try again.');
    return response.data||response.message;
  }
  const desk=(operation,data={})=>api('desk',{session,operation,...data});
  const run=async task=>{
    if(busy)return;
    busy=true;
    const buttons=portal.querySelectorAll('button');
    buttons.forEach(b=>b.disabled=true);
    tell('');
    try{await task();}catch(error){tell(error.message||'Check your connection and try again.',true);}
    finally{busy=false;buttons.forEach(b=>b.disabled=false);}
  };
  function button(text,click){
    const el=node('button',text,{type:'button',class:'secondary'});
    el.onclick=()=>run(click);return el;
  }
  function field(parent,title,name,type='text',max=120,required=true){
    const label=node('label',title);
    const input=node(type==='textarea'?'textarea':'input','',{name,maxlength:max});
    if(type==='textarea')input.rows=3;
    else input.type=type;
    input.required=required;label.append(input);parent.append(label);return input;
  }
  function tick(parent,title,name,value='yes',required=true){
    const label=node('label','',{class:'tick'});
    const input=node('input','',{name,value,type:'checkbox'});
    input.required=required;label.append(input,title);parent.append(label);return input;
  }
  function select(parent,label,options,initial){
    const box=node('label',label);
    const el=node('select');
    for(const [value,text] of options)el.add(new Option(text,value));
    if([...el.options].some(o=>o.value===initial))el.value=initial;
    box.append(el);parent.append(box);return el;
  }
  const adult=form=>tick(form,'I am at least 18 and am taking part as an adult.','adult');
  function form(title){
    const el=node('form');el.method='post';el.append(node('h3',title));portal.append(el);
    el.onsubmit=e=>e.preventDefault();
    return el;
  }
  function submit(el,label,handler){
    el.append(node('button',label,{type:'submit'}));
    el.onsubmit=e=>{
      e.preventDefault();
      const values=Object.fromEntries(new FormData(el));
      run(()=>handler({...values,consent:values.consent==='yes',adult:values.adult==='yes'}));
    };
  }
  function register(){
    const manage=params.has('manage');
    const el=form(manage?'Email me a private access link':'Register your interests');
    const list=node('fieldset');
    if(!manage){
      const keys=Object.entries(catalog.projects).map(([id,p])=>[id,p.title]);
      const project=select(el,'Project',keys,params.get('project'));
      function render(pref){
        list.replaceChildren(node('legend','Email me about the choices I select'));
        for(const kind of catalog.projects[project.value].interests){
          const choice=tick(list,catalog.scopes[kind],'scopes',project.value+':'+kind,false);
          choice.checked=pref===kind;
          const routes=kind==='partner'?catalog.partners:kind==='education'?catalog.roles:null;
          if(routes){
            const route=select(list,kind==='partner'?'Partnership type':'Your role',routes.map((r,i)=>[String(i),r]),pref===kind?params.get('route'):null);
            function change(){
              route.parentNode.hidden=!choice.checked;
              choice.value=project.value+':'+kind+':'+routes[route.value];
            }
            choice.onchange=route.onchange=change;change();
          }
        }
      }
      project.onchange=()=>render(null);render(params.get('type'));el.append(list);
      el.append(node('p','Reviewers and partners can complete a private application after verification. You can register for more projects separately.'));
    }
    field(el,'Email address','email','email',254).autocomplete='email';
    field(el,'Leave blank','website','text',80,false).parentNode.className='trap';
    adult(el);
    if(!manage)tick(el,'I agree to email about the selected interests only. I can withdraw each choice at any time.','consent');
    submit(el,manage?'Request access link':'Send verification link',async data=>{
      const scopes=new FormData(el).getAll('scopes');
      if(!manage&&!scopes.length)throw Error('Select at least one interest.');
      const message=await api('request',{...data,scopes,manage});
      el.reset();tell(manage?'Check your inbox for a private link. It lasts 30 minutes.':message);
      if(!manage)projectReset();
    });
    function projectReset(){el.querySelector('select').dispatchEvent(new Event('change'));}
  }
  async function verify(){
    const {choices}=await api('preview',{access});
    const el=form(choices.length?'Confirm your choices':'Open your private desk');
    if(choices.length){
      const list=node('ul');choices.forEach(c=>list.append(node('li',c)));el.append(list);
      tick(el,'I requested these interests and agree to the listed emails and activities.','consent');
    }
    adult(el);
    submit(el,choices.length?'Confirm and continue':'Continue',async values=>{
      ({session}=await api('enter',{...values,access}));
      await view();
    });
  }
  async function save(operation,data,message){
    await desk(operation,data);await view();tell(message);
  }
  async function view(){
    const data=await desk('view');
    const panel=node('section','',{class:'desk-panel',tabindex:'-1'});
    panel.append(node('h3','Your preferences'),node('p','This private session lasts up to 30 minutes. Sign out when you finish.'));
    portal.replaceChildren(panel);
    panel.append(button('Sign out',async()=>{await desk('exit');session=null;portal.replaceChildren();tell('You’re signed out.');}));
    const scopes=[...data.scopes,...data.beta.map(app=>'beta:'+app),...(data.play?['play']:[])];
    if(!scopes.length)panel.append(node('p','No active choices. Register interests using the link above.'));
    for(const scope of scopes){
      const [id,kind,role]=scope.split(':');
      const title=id==='beta'?'Beta / '+catalog.projects[kind].title:id==='play'?'Google Play tester permission':
        [catalog.projects[id]?.title,catalog.scopes[kind],role].filter(Boolean).join(' / ');
      panel.append(button('Withdraw · '+title,async()=>{
        if(confirm('Withdraw this choice?\n'+title))await save('withdraw',{scope},'Preference withdrawn.');
      }));
    }
    for(const task of data.tasks)review(task);
    if(data.scopes.some(s=>/:(review|advance)$/.test(s))){
      panel.append(node('p','Reviewer status — '+(data.status||'Application needed')));
      const el=form(data.status?'Update reviewer application':'Apply for review access');
      el.append(node('p','Applies to your selected review projects. A new application requires fresh approval. Positive feedback and endorsements are never required.'));
      field(el,'Name','name');field(el,'Professional role','role');field(el,'Organisation (optional)','organisation','text',160,false);
      field(el,'Relevant expertise','expertise','textarea',500);field(el,'Preferred contribution','contribution','text',180);field(el,'Availability','availability');
      adult(el);tick(el,'I agree to the use of these details to assess my application and arrange reviews.','consent');
      submit(el,'Submit for approval',v=>save('apply',v,'Application submitted. Access requires approval and a specific assignment.'));
    }
    for(const scope of data.scopes.filter(s=>s.includes(':partner:'))){
      const [code,,type]=scope.split(':');
      const el=form(catalog.projects[code].title+' · '+type);
      field(el,'Name','name');field(el,'Organisation (optional)','organisation','text',160,false);
      field(el,'How would you like to work together?','proposal','textarea',800);
      tick(el,'I agree to the use of these details to assess and respond to this enquiry.','consent');
      submit(el,'Submit proposal',v=>save('partner',{...v,scope},'Proposal received. This does not activate a commercial account.'));
    }
    panel.focus();
  }
  function review(task){
    const el=form(task.title+' · revision '+task.revision);
    el.append(node('p','Private review until '+new Date(task.until).toLocaleDateString('en-GB')+'. Keep the file private and delete it after the round.'));
    el.append(button('Get assigned copy',async()=>{
      const pieces=[];let format,parts=1;
      for(let part=0;part<parts;part++){
        const result=await desk('material',{task:task.key,part});
        ({format,parts}=result);pieces.push(Uint8Array.from(atob(result.data),c=>c.charCodeAt(0)));
      }
      const url=URL.createObjectURL(new Blob(pieces,{type:'application/octet-stream'}));
      const a=node('a','',{download:'review-r'+task.revision+'.'+format,href:url});a.click();
      setTimeout(()=>URL.revokeObjectURL(url),10000);
    }));
    catalog.fields.forEach((label,i)=>field(el,label,'note'+i,'textarea',450));
    tick(el,'I agree to share my independent review privately with the project team.','consent');
    submit(el,'Submit private feedback',v=>save('feedback',{task:task.key,consent:v.consent,notes:catalog.fields.map((_,i)=>v['note'+i])},'Feedback saved. Thank you.'));
  }
  window.addEventListener('pagehide',()=>{if(session){session=null;portal.replaceChildren();}});
  run(async()=>{
    catalog=await (await fetch('/public-assets/catalogue.json')).json();
    if(access)await verify();else register();
    if(location.hash==='#choose')document.querySelector('#choose').scrollIntoView();
  });
})();
