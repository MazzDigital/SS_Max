// Display-only Excel number-format subset. Never changes stored cell values.
const builtins={0:'General',1:'0',2:'0.00',3:'#,##0',4:'#,##0.00',5:'$#,##0;($#,##0)',6:'$#,##0;[Red]($#,##0)',7:'$#,##0.00;($#,##0.00)',8:'$#,##0.00;[Red]($#,##0.00)',9:'0%',10:'0.00%',11:'0.00E+00',14:'m/d/yy',15:'d-mmm-yy',16:'d-mmm',17:'mmm-yy',18:'h:mm AM/PM',19:'h:mm:ss AM/PM',20:'h:mm',21:'h:mm:ss',22:'m/d/yy h:mm',37:'#,##0;(#,##0)',38:'#,##0;[Red](#,##0)',39:'#,##0.00;(#,##0.00)',40:'#,##0.00;[Red](#,##0.00)',45:'mm:ss',46:'[h]:mm:ss',47:'mmss.0',49:'@'};
const pad=(n,k=2)=>String(n).padStart(k,'0'),months=['January','February','March','April','May','June','July','August','September','October','November','December'],days=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
export function formatCode(id,custom){return custom?.get(+id)||builtins[+id]||'General'}
function sections(code){let a=[''],quote=false;for(let i=0;i<code.length;i++){let c=code[i];if(c==='\\'&&i+1<code.length){a[a.length-1]+=c+code[++i];continue}if(c==='"')quote=!quote;if(c===';'&&!quote)a.push('');else a[a.length-1]+=c}return a}
function tokenize(s){let a=[];for(let i=0;i<s.length;){let c=s[i];if(c==='"'){let j=s.indexOf('"',i+1);if(j<0)j=s.length;a.push(['lit',s.slice(i+1,j)]);i=j+1;continue}if(c==='\\'||c==='*'){if(c==='\\')a.push(['lit',s[i+1]||'']);i+=2;continue}if(c==='_'){a.push(['lit',' ']);i+=2;continue}if(c==='['){let j=s.indexOf(']',i);if(j<0)return null;let b=s.slice(i+1,j);if(/^[hms]+$/i.test(b))a.push(['elapsed',b.toLowerCase()]);else if(/^\$[^-]*/.test(b)){let symbol=b.slice(1).split('-')[0];if(symbol)a.push(['lit',symbol])}else if(!/^(?:black|blue|cyan|green|magenta|red|white|yellow|color\d+)$/i.test(b))return null;i=j+1;continue}let m=/^(AM\/PM|A\/P|y+|m+|d+|h+|s+)/i.exec(s.slice(i));if(m){a.push(['date',m[0].toLowerCase()]);i+=m[0].length;continue}a.push(['char',c]);i++}return a}
// Classify calendar formats using the same tokens as the renderer, not literal text.
export function isCalendarFormat(code='General'){
 const t=tokenize(sections(code)[0]);if(!t)return false;
 if(t.some(([kind,v])=>kind==='date'&&/^[yd]/.test(v)))return true;
 return t.some(([kind,v])=>kind==='date'&&v.startsWith('m'))&&!t.some(([kind,v])=>kind==='elapsed'||kind==='date'&&/^(h|s|am|a\/p)/.test(v));
}
export function calendarInput(text,date1904=false,yearNow=new Date().getFullYear()){
 const value=text.trim();let m=/^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(value),us=/^(\d{1,2})([\/-])(\d{1,2})(?:\2(\d{2}|\d{4}))?$/.exec(value);
 if(!m&&!us){
  if(/^\d{1,4}[\/-]\d/.test(value))throw Error('Enter a valid date (M/D/YYYY or YYYY-MM-DD).');
  return null;
 }
 let y,mo,d;if(m){[y,mo,d]=m.slice(1).map(Number)}else{mo=+us[1];d=+us[3];y=us[4]===undefined?yearNow:+us[4];if(us[4]?.length===2)y+=y<30?2000:1900}
 // Excel preserves the historical fictitious 1900 leap day in the 1900 system.
 if(!date1904&&y===1900&&mo===2&&d===29)return 60;
 const dt=new Date(Date.UTC(y,mo-1,d));
 if(y<1900||y>9999||dt.getUTCFullYear()!==y||dt.getUTCMonth()!==mo-1||dt.getUTCDate()!==d)throw Error('Enter a valid date.');
 let serial=(dt.getTime()-Date.UTC(date1904?1904:1899,date1904?0:11,date1904?1:31))/86400000;
 if(!date1904&&serial>=60)serial++;if(serial<0)throw Error('Date precedes workbook date system.');return serial;
}
function formatDate(tokens,value,date1904){if(value<0||!Number.isFinite(value)||value>2958465)return null;let day=Math.floor(value),secs=Math.floor((value-day)*86400+1e-6);if(secs>=86400){day++;secs=0}let d=new Date(Date.UTC(date1904?1904:1899,date1904?0:11,date1904?1:31)+(day-(date1904?0:day>=60?1:0))*86400000);let y=d.getUTCFullYear(),mon=d.getUTCMonth()+1,dt=d.getUTCDate();if(!date1904&&day===60){y=1900;mon=2;dt=29}let h=Math.floor(secs/3600),min=Math.floor(secs/60)%60,sec=secs%60,amp=tokens.some(t=>t[1]==='am/pm'||t[1]==='a/p');let result='';for(let i=0;i<tokens.length;i++){let [type,t]=tokens[i];if(type==='elapsed'){result+=pad(Math.floor(value*(t[0]==='h'?24:t[0]==='m'?1440:86400)),t.length);continue}if(type!=='date'){result+=t;continue}let l=t.length,k=t[0],prev=tokens.slice(0,i).reverse().find(q=>q[0]==='date'||q[0]==='elapsed')?.[1],next=tokens.slice(i+1).find(q=>q[0]==='date'||q[0]==='elapsed')?.[1];if(t==='am/pm'||t==='a/p'){result+=h<12?(t==='a/p'?'A':'AM'):(t==='a/p'?'P':'PM');continue}if(k==='y')result+=l<=2?pad(y%100):pad(y,4);else if(k==='d')result+=l===1?dt:l===2?pad(dt):l===3?days[d.getUTCDay()].slice(0,3):days[d.getUTCDay()];else if(k==='m'){let minute=(prev?.startsWith('h')||next?.startsWith('s'));if(minute)result+=l===1?min:pad(min);else result+=l===1?mon:l===2?pad(mon):l===3?months[mon-1].slice(0,3):l===5?months[mon-1][0]:months[mon-1]}else if(k==='h'){let hour=amp?h%12||12:h;result+=l===1?hour:pad(hour)}else if(k==='s')result+=l===1?sec:pad(sec);else return null}return result}
export function displayValue(value,code='General',date1904=false){
 if(value===null||value===undefined)return '';
 if(typeof value!=='number'||!Number.isFinite(value)||code==='General'||code==='@')return String(value);
 let parts=sections(code),neg=value<0,idx=neg&&parts.length>1?1:value===0&&parts.length>2?2:0,section=parts[idx];if(!section)return '';
 let t=tokenize(section);if(!t)return String(value);if(t.some(x=>x[0]==='date'||x[0]==='elapsed'))return formatDate(t,value,date1904)??String(value);
 let plain=t.map(x=>x[1]).join('');let m=/[0#?,]+(?:\.[0#?]+)?/.exec(plain);if(!m)return plain;let start=m.index,end=start+m[0].length;if(/[0#?]/.test(plain.slice(end))||plain.includes('E+')||plain.includes('E-')||plain.includes('/'))return String(value);
 let pattern=m[0],ip=pattern.split('.')[0],fp=pattern.split('.')[1]||'',scaled=Math.abs(value)*(plain.includes('%')?100:1);
 if(fp.length>15||ip.replaceAll(',','').length>21||ip.endsWith(','))return String(value);
 let n=scaled.toLocaleString('en-US',{useGrouping:ip.includes(','),minimumIntegerDigits:Math.max(1,(ip.match(/0/g)||[]).length),minimumFractionDigits:(fp.match(/0/g)||[]).length,maximumFractionDigits:fp.length});
 if(scaled===0&&!ip.includes('0')&&!fp.includes('0'))n='';
 return (neg&&idx===0?'-':'')+plain.slice(0,start)+n+plain.slice(end);
}
