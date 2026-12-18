import {service} from '../bridge/radar.mjs'
const saving = new Map()
export default async function handler(req,res) {
  res.setHeader('Cache-Control','no-store')
  if(req.headers.origin!=='https://c15c.github.io')return res.status(403).end()
  res.setHeader('Access-Control-Allow-Origin',req.headers.origin)
  res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type')
  res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS')
  if(req.method==='OPTIONS')return res.status(204).end()
  const key=process.env.BRIDGE_KEY
  if(!key||key.length<32||req.headers.authorization!=='Bearer '+key)return res.status(401).end()
  if(req.method!=='POST')return res.status(405).end()
  try {
    const input=typeof req.body==='string'?JSON.parse(req.body):req.body
    const radar=service(process.env)
    if(input.action==='index')return res.json(await radar.index(input.since))
    if(input.action==='summary')return res.json(await radar.summary(input.pageId))
    if(input.action==='createManual'){
      const slot='manual:'+input.id;
      if(!saving.has(slot))saving.set(slot,radar.createManual(input).finally(()=>saving.delete(slot)));
      return res.json(await saving.get(slot));
    }
    if(input.action==='create'){
      if(!saving.has(input.id)){
        saving.set(input.id,radar.create(input).finally(()=>saving.delete(input.id)))
      }
      return res.json(await saving.get(input.id))
    }
    return res.status(400).end()
  }catch(error){
    return res.status(502).json({error:error.message})
  }
}
