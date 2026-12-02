import * as vscode from 'vscode';
import { AstBuilder, GherkinClassicTokenMatcher, Parser } from '@cucumber/gherkin';
import { IdGenerator } from '@cucumber/messages';
const { buildGraph } = require('../lib/graph');

type Step = { keyword: string; keywordType?: string; text: string; location: {line:number}; dataTable?: {rows: {cells: {value:string}[]}[]}; docString?: {content:string;mediaType?:string} };
type Section = {name:string; description?:string; keyword?:string; steps?:Step[]; children?:Child[]; examples?:{name:string;tableHeader?:Row;tableBody?:Row[]}[]};
type Row = {cells:{value:string}[]};
type Child = {background?:Section;scenario?:Section;rule?:Section};
const esc = (s:unknown) => String(s ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
function table(rows:Row[]):string {
  return '<table>'+rows.map(row=>'<tr>'+row.cells.map(c=>'<td>'+esc(c.value)+'</td>').join('')+'</tr>').join('')+'</table>';
}
function render(section:Section):string {
  return '<section><h2>'+esc(section.keyword)+' '+esc(section.name)+'</h2><p>'+esc(section.description)+'</p>'+
  (section.steps??[]).map(s=>'<div class="step"><b>'+esc(s.keyword)+'</b> '+esc(s.text)+(s.dataTable?table(s.dataTable.rows):'')+(s.docString?'<pre>'+esc(s.docString.content)+'</pre>':'')+'</div>').join('')+
  (section.examples??[]).map(e=>'<h3>Examples: '+esc(e.name)+'</h3>'+table([...(e.tableHeader?[e.tableHeader]:[]),...(e.tableBody??[])])).join('')+
  (section.children??[]).map(c=>render((c.background??c.scenario??c.rule)!)).join('')+'</section>';
}
function paths(section:Section,uri:string, inherited:Step[]=[], prefix=''):any[] {
  const children=section.children??[];
  const background=children.flatMap(c=>c.background?.steps??[]);
  const pre=[...inherited,...background];
  return children.flatMap(c=>{
    if(c.rule) return paths(c.rule,uri,pre,prefix+c.rule.name+' / ');
    if(!c.scenario) return [];
    let type='Unknown';
    return [{name:prefix+c.scenario.name,uri,steps:[...pre,...(c.scenario.steps??[])].map(s=>{
      if(s.keywordType && s.keywordType!=='Conjunction') type=s.keywordType;
      return {type,text:s.text,line:s.location.line,argument:s.dataTable? s.dataTable.rows.map(r=>r.cells.map(c=>c.value)):s.docString?[s.docString.mediaType,s.docString.content]:null};
    })}];
  });
}
function graphHtml(graph:any):string {
  const children=new Map<number,number[]>();
  for(const e of graph.edges) children.set(e.from,[...(children.get(e.from)??[]),e.to]);
  const byId=new Map<number,any>(graph.nodes.map((n:any)=>[n.id,n]));
  let leaf=0,maxDepth=0;
  const pos=new Map<number,{x:number;y:number}>();
  function layout(id:number,depth:number):number {
    maxDepth=Math.max(depth,maxDepth);
    const ys=(children.get(id)??[]).map(c=>layout(c,depth+1));
    const y=ys.length?(ys[0]+ys[ys.length-1])/2:++leaf*70;
    pos.set(id,{x:depth*250+20,y});return y;
  }
  layout(0,0);
  return '<p>Specified scenario paths; outline steps are templates. Step-definition matching is not yet available.</p><div class="graph"><svg width="'+(maxDepth*250+250)+'" height="'+(leaf*70+70)+'" xmlns="http://www.w3.org/2000/svg">'+
  graph.edges.map((e:any)=>{const a=pos.get(e.from)!,b=pos.get(e.to)!;return '<path d="M'+(a.x+210)+' '+a.y+' H'+(b.x-20)+' V'+b.y+' H'+b.x+'" fill="none" stroke="currentColor"/>';}).join('')+
  [...pos].map(([id,p])=>{const n=byId.get(id);const label=n?n.text:'Scenarios';return '<g><title>'+esc(n? n.occurrences.map((o:any)=>o.scenario+' — '+o.uri+':'+o.line).join('\n'):'Root')+'</title><rect x="'+p.x+'" y="'+(p.y-22)+'" width="210" height="44" rx="6"/><text x="'+(p.x+8)+'" y="'+(p.y+4)+'">'+esc(label.length>29?label.slice(0,26)+'…':label)+'</text></g>';}).join('')+'</svg></div>';
}
export function activate(context:vscode.ExtensionContext):void {
  const parser=new Parser(new AstBuilder(IdGenerator.incrementing()),new GherkinClassicTokenMatcher());
  function open(mode:'preview'|'graph') {
    const selected=vscode.window.activeTextEditor?.document;
    const panel=vscode.window.createWebviewPanel('featureView',mode==='preview'?'Feature Preview':'Behavior Graph',vscode.ViewColumn.Beside,{enableScripts:false});
    let revision=0;
    async function refresh() {
      const current=++revision;
      const uris=mode==='preview'&&selected?.uri.path.endsWith('.feature')?[selected.uri]:await vscode.workspace.findFiles('**/*.feature','**/{node_modules,.git}/**',200);
      const content:string[]=[], all:any[]=[];
      for(const uri of uris) {
        try {
          const doc=await vscode.workspace.openTextDocument(uri);
          const feature=parser.parse(doc.getText()).feature as Section|undefined;
          if(feature){content.push(render(feature));all.push(...paths(feature,uri.toString(),[],feature.name+' / '));}
        } catch(e){content.push('<p>'+esc(uri.path)+': '+esc(e)+'</p>');}
      }
      if(current!==revision)return;
      const body=mode==='preview'?content.join(''):graphHtml(buildGraph(all.slice(0,200)))+content.filter(c=>c.startsWith('<p>')).join('');
      panel.webview.html='<!DOCTYPE html><html><head><meta charset="UTF-8"><meta http-equiv="Content-Security-Policy" content="default-src &apos;none&apos;; style-src &apos;unsafe-inline&apos;"><style>body{font-family:var(--vscode-font-family);color:var(--vscode-foreground);padding:20px}section{border-left:2px solid var(--vscode-panel-border);padding:8px 16px;margin:10px 0}p{white-space:pre-wrap}.step{padding:6px}td{padding:6px;border:1px solid var(--vscode-panel-border)}table{border-collapse:collapse}.graph{overflow:auto}rect{fill:var(--vscode-editor-background);stroke:currentColor}text{fill:currentColor;font-size:12px}</style></head><body><h1>'+ (mode==='preview'?'Feature preview':'Behavior graph')+'</h1><p>Showing up to 200 feature files / 200 graph scenarios.</p>'+body+'</body></html>';
    }
    const watcher=vscode.workspace.createFileSystemWatcher('**/*.feature');
    const update=()=>{void refresh().catch(e=>{void vscode.window.showErrorMessage(String(e));});};
    const subscriptions=[watcher,watcher.onDidCreate(update),watcher.onDidChange(update),watcher.onDidDelete(update),vscode.workspace.onDidChangeTextDocument(e=>{if(e.document.uri.path.endsWith('.feature'))update();})];
    panel.onDidDispose(()=>{revision++;subscriptions.forEach(s=>s.dispose());});
    update();
  }
  context.subscriptions.push(vscode.commands.registerCommand('featureView.open',()=>open('preview')),vscode.commands.registerCommand('featureView.graph',()=>open('graph')));
}
export function deactivate():void {}
