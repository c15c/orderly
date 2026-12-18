const idPattern = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i
const text = parts => (parts || []).map(p => p.plain_text ?? p.text?.content ?? '').join('').trim()
const rich = content => [{type:'text', text:{content}}]
const prop = (block) => block[block.type] || {}
const available = page => !page.archived && !page.in_trash
const clean = value => value.replace(/-/g,'').toLowerCase()
const wait = ms => new Promise(resolve => setTimeout(resolve,ms))

export function actions(blocks) {
  const items = []
  let mine = false
  for (const block of blocks) {
    const value = prop(block)
    const line = text(value.rich_text).replace(/\[\^https?:\/\/[^\]]+\]/g,'').trim()
    if (/^heading_/.test(block.type) || /^(action items for cisco|commitments made by cisco|general action items|commitments made to cisco):?$/i.test(line)) {
      mine = /^(action items for cisco|commitments (?:made )?by cisco|cisco[’']s commitments):?$/i.test(line)
      continue
    }
    if (!mine || !available(block) || value.checked || !line) continue
    if (!['to_do','bulleted_list_item','numbered_list_item'].includes(block.type)) continue
    const title = line.replace(/^\[ \]\s*/,'').replace(/^@?Cisco(?: Sara)?:\s*/i,'').trim()
    if (!title || /^(?:none|n\/a|(?:there (?:are|were) )?no (?:action(?:able)? (?:items?|commitments?)|actions?|tasks?|commitments?)(?:\s+(?:identified|assigned|required|recorded|noted))?(?:\s+(?:for|assigned to)\s+(?:Cisco(?: Sara)?|you|me))?)[.!]?$/i.test(title)) continue
    const explicit = title.match(/\b(?:by|due|before)\s*:?\s*(\d{4}-\d{2}-\d{2})\b/i)
    const due = value.rich_text.find(p=>p.mention?.date)?.mention.date.start.slice(0,10) || explicit?.[1] || ''
    items.push({id:block.id,title,due})
  }
  return items
}

export function service(env, request = fetch) {
  const meetings = env.MEETING_DATA_SOURCE_ID
  const tasks = env.NOTION_DATA_SOURCE_ID
  if (![meetings,tasks].every(id=>idPattern.test(id)) || !env.NOTION_TOKEN) throw Error('Radar connection is incomplete.')
  let next = 0
  async function call(path,body) {
    for (let attempt=0;attempt<3;attempt++) {
      await wait(Math.max(0,next-Date.now()))
      next=Date.now()+350
      const response=await request('https://api.notion.com/v1/'+path,{
        method:body?'POST':'GET',
        headers:{Authorization:'Bearer '+env.NOTION_TOKEN,'Notion-Version':'2026-03-11','Content-Type':'application/json'},
        body:body?JSON.stringify(body):undefined
      })
      if(response.ok)return response.json()
      if(response.status===429){
        await wait(Math.max(1000,Number(response.headers.get('Retry-After')||1)*1000))
        continue
      }
      if([403,404].includes(response.status))throw Error('Check Orderly access to Meeting Notes and Tasks in Notion.')
      throw Error('Notion returned '+response.status+'.')
    }
    throw Error('Notion is busy. Try again shortly.')
  }
  async function query(source,filter){
    let cursor
    const rows=[]
    do {
      const page=await call('data_sources/'+source+'/query',{filter,page_size:100,start_cursor:cursor})
      rows.push(...page.results.filter(available))
      cursor=page.next_cursor || undefined
    }while(cursor)
    return rows
  }
  async function children(id){
    let cursor
    const rows=[]
    do {
      const page=await call('blocks/'+id+'/children?page_size=100'+(cursor?'&start_cursor='+encodeURIComponent(cursor):''))
      rows.push(...page.results.filter(available))
      cursor=page.next_cursor
    }while(cursor)
    return rows
  }
  const assigned = page => !env.NOTION_ASSIGNEE_ID || page.properties.Assignee?.people?.some(person=>person.id===env.NOTION_ASSIGNEE_ID)
  const describe = page => ({
    id:page.id,title:text(page.properties.Tasks.title),url:page.url,
    status:page.properties.Status?.status?.name,radarId:text(page.properties['Radar ID']?.rich_text),
    due:page.properties['Due Date']?.date?.start || ''
  })
  async function index(since){
    const cutoff = new Date(Date.now()-14*86400000).toISOString()
    const after = typeof since==='string' && since>cutoff && since<new Date().toISOString()?since:cutoff
    const edited = date=>({timestamp:'last_edited_time',last_edited_time:{on_or_after:date}})
    const pages=await query(meetings,edited(after))
    const orders=await query(tasks,{or:[edited(cutoff),...['To Do','In Progress','Waiting','Backlog'].map(equals=>({property:'Status',status:{equals}}))]})
    return {
      meetings:pages.map(p=>({id:p.id,edited:p.last_edited_time,created:p.created_time,
        name:text(p.properties.Name?.title)||'Meeting',url:p.url})),
      orders:orders.filter(assigned).filter(p=>p.properties.Bucket?.select?.name!=='Delete').map(describe)
    }
  }
  async function summary(pageId){
    if(!idPattern.test(pageId))throw Error('Invalid meeting.')
    const page=await call('pages/'+pageId)
    if(!available(page)||clean(page.parent.data_source_id||'')!==clean(meetings))throw Error('Meeting unavailable.')
    const notes=[]
    async function scan(id,depth){
      for(const block of await children(id)){
        if(['meeting_notes','transcription'].includes(block.type))notes.push(prop(block))
        else if(depth<3 && (block.type==='child_page'||(block.has_children && ['column_list','column','toggle','callout','synced_block','heading_1','heading_2','heading_3'].includes(block.type))))await scan(block.id,depth+1)
      }
    }
    await scan(pageId,0)
    const items=[]
    let pending=false
    for(const note of notes){
      const id=note.children?.summary_block_id
      if(!id){pending=true;continue}
      const rows=await children(id)
      for(const row of rows){
        if(row.has_children && /^heading_/.test(row.type))row.nested=await children(row.id)
      }
      items.push(...actions(rows.flatMap(row=>[row,...(row.nested||[])])))
    }
    return {items,pending,found:notes.length>0,url:page.url,name:text(page.properties.Name?.title)||'Meeting'}
  }
  async function create(input){
    const {pageId,id,due}=input
    const title=typeof input.title==='string'?input.title.trim():''
    if(!idPattern.test(id)||!title||title.length>2000||!/^\d{4}-\d{2}-\d{2}$/.test(due))throw Error('Check task title and date.')
    const source=await summary(pageId)
    if(!source.items.some(item=>item.id===id))throw Error('The meeting changed. Refresh Radar.')
    const existing=await query(tasks,{property:'Radar ID',rich_text:{equals:id}})
    if(existing.some(p=>!assigned(p)))throw Error('This commitment is already assigned.')
    const found=existing.find(p=>p.properties.Status?.status?.name!=='Cancelled'&&p.properties.Bucket?.select?.name!=='Delete')
    if(found)return describe(found)
    const properties={
      Tasks:{title:rich(title)},Status:{status:{name:'To Do'}},
      'Due Date':{date:{start:due}},'Radar ID':{rich_text:rich(id)},
      'Source Meeting':{url:source.url},Meeting:{rich_text:rich(source.name.slice(0,2000))}
    }
    if(env.NOTION_ASSIGNEE_ID)properties.Assignee={people:[{id:env.NOTION_ASSIGNEE_ID}]}
    const page=await call('pages',{parent:{type:'data_source_id',data_source_id:tasks},properties})
    return describe(page)
  }
  async function createManual(input){
    const {id,due}=input;
    const title=typeof input.title==='string'?input.title.trim():'';
    const project=typeof input.project==='string'?input.project.trim():'';
    const details=typeof input.details==='string'?input.details.trim():'';
    if(!idPattern.test(id)||!title||title.length>200||project.length>80||details.length>2000||!/^\d{4}-\d{2}-\d{2}$/.test(due))throw Error('Check task title and date.');
    const manualId='manual:'+id;
    const existing=await query(tasks,{property:'Radar ID',rich_text:{equals:manualId}});
    if(existing.some(p=>!assigned(p)))throw Error('This task is already assigned.');
    const found=existing.find(p=>available(p));if(found)return describe(found);
    const properties={Tasks:{title:rich(title)},Status:{status:{name:'To Do'}},'Due Date':{date:{start:due}},'Radar ID':{rich_text:rich(manualId)}};
    if(env.NOTION_ASSIGNEE_ID)properties.Assignee={people:[{id:env.NOTION_ASSIGNEE_ID}]};
    const children=[];
    if(project)children.push({object:'block',type:'paragraph',paragraph:{rich_text:rich('Project: '+project)}});
    for(const line of details.split('\n').map(v=>v.trim()).filter(Boolean))children.push({object:'block',type:'to_do',to_do:{rich_text:rich(line),checked:false}});
    if(children.length>100)throw Error('Use at most 100 action lines.');
    const page=await call('pages',{parent:{type:'data_source_id',data_source_id:tasks},properties,...(children.length?{children}:{})});
    return describe(page);
  }
  return {index,summary,create,createManual}
}
