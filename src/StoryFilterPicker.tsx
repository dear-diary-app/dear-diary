import React,{useEffect,useRef}from'react';
import'./StoryFilterPicker.css';
export const STORY_FILTERS=[
 {name:'Original',value:'none'},
 {name:'Warm',value:'sepia(.45) saturate(.9)'},
 {name:'Mono',value:'grayscale(1)'},
 {name:'Pop',value:'saturate(1.35) contrast(1.06)'},
 {name:'Golden',value:'sepia(.3) saturate(1.3) brightness(1.08)'},
 {name:'Cool',value:'sepia(.15) hue-rotate(165deg) saturate(.85)'},
 {name:'Fade',value:'contrast(.82) brightness(1.12) saturate(.75)'},
 {name:'Rose',value:'sepia(.22) hue-rotate(315deg) saturate(1.2)'},
 {name:'Noir',value:'grayscale(1) contrast(1.4) brightness(.9)'},
 {name:'Vintage',value:'sepia(.65) contrast(.9) saturate(.7)'},
]as const;
function FilterTile({image,name,value,selected,onSelect}:{image?:HTMLImageElement;name:string;value:string;selected:boolean;onSelect:()=>void}){const canvas=useRef<HTMLCanvasElement>(null);useEffect(()=>{const c=canvas.current;if(!c||!image?.naturalWidth)return;const ctx=c.getContext('2d');if(!ctx)return;const size=Math.min(image.naturalWidth,image.naturalHeight);ctx.filter=value;ctx.drawImage(image,(image.naturalWidth-size)/2,(image.naturalHeight-size)/2,size,size,0,0,144,144);},[image,value]);return <button type="button" className={'dd-story-filter-tile'+(selected?' is-selected':'')} aria-label={name+' photo filter'} aria-pressed={selected} onClick={onSelect}><span className="dd-story-filter-swatch"><canvas ref={canvas} width={144} height={144} aria-hidden="true"/>{selected&&<i aria-hidden="true">✓</i>}</span><span className="dd-story-filter-name">{name}</span></button>;}
export function StoryFilterPicker({image,value,onChange}:{image?:HTMLImageElement;value:string;onChange:(value:string)=>void}){return <div className="dd-story-filter-picker"><div className="dd-story-filter-heading"><span>Photo filter</span><small>{STORY_FILTERS.find(f=>f.value===value)?.name||'Original'}</small></div><div className="dd-story-filter-strip" role="group" aria-label="Photo filters">{STORY_FILTERS.map(f=><FilterTile key={f.name} image={image} name={f.name} value={f.value} selected={value===f.value} onSelect={()=>onChange(f.value)}/>)}</div></div>;}
