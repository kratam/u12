import {execFileSync} from 'node:child_process'
import {readFileSync,writeFileSync,renameSync} from 'node:fs'
process.chdir(import.meta.dirname)
const source='https://www.jegkorongszovetseg.hu/u12/bajnoksag'
function get(url,input=''){
  return execFileSync('curl',['-fsSL','--max-time','35','--retry','2','-e',source,'-K','-',url],{input,encoding:'utf8',maxBuffer:16000000})
}
const key=get(source).match(/apiKey:\s*'([a-z0-9]+)'/i)?.[1]
if(!key) throw Error('Az MJSZ oldalán változott a beállítás.')
function api(path){
  const response=JSON.parse(get('https://api.icehockey.hu/vbr/v2/'+path,'header = "x-api-key: '+key+'"'))
  if(!Array.isArray(response.data))throw Error(path)
  return response.data
}
const season=api('championship-seasons?championshipName=U-12+Bajnoks%C3%A1g').find(s=>s.seasonName==='2026-2027')
const query='?championshipId='+season.championshipId
const sections=api('championship-sections'+query).filter(s=>s.phases.length).sort((a,b)=>a.sectionName.localeCompare(b.sectionName))
const teams={},groups=[]
for(const section of sections)for(const phase of section.phases){
  const games=api('games-list'+query+'&phaseId='+phase.phaseId)
  const rows=[]
  for(const g of games){
    const {homeTeam:h,awayTeam:a,structuredPeriodResults:r}=g
    if(!h?.id||!a?.id)continue
    for(const t of [h,a])teams[t.id]=[t.longName,t.logo||t.clubLogo]
    // A negyedik játékrész csak a szöveges eredményben jelenik meg.
    const parts=(g.result||'').replace(/[()\s]/g,'').split(',')
    const scores=[1,2,3].map(i=>r?.[i]??parts[i-1])
    if(r?.[4]||parts.length===4)scores.push(r?.[4]??parts[3])
    const periods=scores.map(x=>/^\d+:\d+$/.test(x)?x:null)
    const valid=g.period==='end'&&periods.some(Boolean)
    const venue=g.location?.locationName||''
    const tv=Boolean(g.location?.hasStudioAutomatedCamera&&!g.broadcastForbidden)
    rows.push([g.gameId,g.gameDate.slice(0,10),h.id,a.id,valid?periods:null,g.gameDate.slice(11,16),venue,tv,g.gameStatus])
  }
  console.log(section.sectionName,phase.phaseId,games.length,rows.filter(x=>x[4]).length,[...new Set(games.map(g=>g.gameStatus+'/'+g.period+'/'+g.decision))])
  groups.push({section:section.sectionName,round:phase.phaseType.phaseTypeName,region:phase.phaseSubType?.phaseSubTypeName||'',rows})
}
if(!['U-12 A','U-12 B','U-12 C'].every(section=>groups.some(g=>g.section===section&&g.rows.some(row=>row[4]))) ||
   groups.reduce((count,g)=>count+g.rows.filter(row=>row[4]).length,0)<200)
  throw Error('Hiányos eredménylista, a korábbi tabella marad érvényben.')
const logos=new Map()
for(const team of Object.values(teams)){
  const url=team[1]
  if(!url?.startsWith('https://ivr-api.icehockey.hu/'))continue
  if(!logos.has(url)){
    try{
      const image=execFileSync('curl',['-fsSL','--max-time','10',url])
      const type=image[0]===137?'png':image[0]===255?'jpeg':null
      logos.set(url,type?'data:image/'+type+';base64,'+image.toString('base64'):url)
    }catch{logos.set(url,url)}
  }
  team[1]=logos.get(url)
}
console.log('Logók',logos.size,[...logos.values()].filter(x=>x.startsWith('https')).length)
// Előre kiszámított oda-vissza közúti távolságok, hogy a frissítés ne függjön az útvonaltervezőtől.
const {bases,venues,km}=JSON.parse(readFileSync('travel.json','utf8'))
const data={teams,groups,updated:new Date(),bases,venues,km}
// A Floating UI 1.8.0 az önálló HTML része, betöltéskor nincs szükség hálózatra.
const library=['core','dom'].map(pkg=>readFileSync('vendor/floating-ui.'+pkg+'.umd.min.js','utf8')).join(';\n')
const template=readFileSync('template.html','utf8').replace('/*FLOATING_UI*/',()=> '/*! '+readFileSync('vendor/LICENSE','utf8')+'*/\n'+library)
writeFileSync('index.tmp',template.replace('/*DATA*/',()=>JSON.stringify(data).replaceAll('<','\\u003c')))
renameSync('index.tmp','index.html')
