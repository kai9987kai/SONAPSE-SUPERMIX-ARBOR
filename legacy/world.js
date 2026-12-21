/* Interactive replica of the pinned WAYFINDER step logic. Validate against Python
   action for action with parity.cjs. Not used to generate benchmark results. */
'use strict';
class Wayfinder {
  constructor(row,cue,mode) {
    this.row=row; this.cue=cue; this.mode=mode; this.L=row.widths.length;
    this.x=0; this.y=0; this.t=0; this.end=''; this.pushed=-1; this.recovered=-1;
  }
  observe() {
    return [!this.t && this.mode!=='miss'?this.cue:0, +(this.y===this.L),
      this.x/2, +(this.row.widths[this.y]===2),1];
  }
  advance(a) {
    if(this.end||![0,1,2].includes(a)) throw Error('Invalid world action');
    this.t++;
    if(this.y===this.L) {
      if(a) {this.x=2*a-3; this.end=this.x===this.cue?'success':'wrong';}
    } else if(a) {
      const w=this.row.widths[this.y];
      this.x=Math.min(w,Math.max(-w,this.x+2*a-3));
    } else if(!this.x) {
      this.y++;
      if(this.mode==='train_push'&&this.y===2||this.mode==='detour'&&this.y===12) {
        this.x=this.row.side*(this.mode==='train_push'?1:2);
        this.pushed=this.t;
      }
    }
    if(this.pushed>=0&&!this.x&&this.recovered<0) this.recovered=this.t-this.pushed;
    if(!this.end&&this.t>=this.L+9) this.end='timeout';
  }
}
if(typeof module!=='undefined'&&module.exports) module.exports=Wayfinder;
