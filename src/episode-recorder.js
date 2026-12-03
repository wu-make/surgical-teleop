import {trailName} from './episode-destination.js';
const armJoints = ['shoulder_pitch', 'shoulder_roll', 'shoulder_yaw', 'elbow', 'wrist_roll', 'wrist_pitch', 'wrist_yaw'];
export const jointNames = Object.fromEntries(['left', 'right'].map(side => [
  side, armJoints.map(joint => side + '_' + joint + '_joint')
]));

function armState(side, view, state) {
  const tool = state.tools[side], tip = view.assemblies.tools[side];
  return {
    q_rad: jointNames[side].map(name => view._jointByName.get(name).userData.angle),
    tip_m: tip.tipPosition.toArray(), tip_xyzw: tip.tipQuaternion.toArray(),
    hand_m: view.handPositions[side].toArray(), hand_xyzw: view.handQuaternions[side].toArray(),
    target_m: [...tool.position], wrist_rad: [...tool.wrist], jaw_open: tool.jaw,
    ik_error_m: view.armErrors[side]
  };
}

export function episodeSample({sim, view, tissue, controller, demo, assist, keys}) {
  const state = sim.state, camera = view.endoCamera;
  const {width,height,mini} = view.lastCameraLayout;
  return {
    inset_xywh_normalized:[mini.x/width, 1-(mini.y+mini.height)/height, mini.width/width, mini.height/height],
    sim_s: state.elapsed, view: view.mode, selected: state.selected,
    keys: [...keys].sort(), demo: demo.active, paused: state.paused, cutting_enabled: state.cutting,
    boundary_assist: assist, left: armState('left', view, state), right: armState('right', view, state),
    scope: {command:[state.scope.depth,state.scope.yaw,state.scope.pitch,state.scope.roll,camera.fov],follow:state.scope.follow,position_m: camera.position.toArray(), orientation_xyzw: camera.quaternion.toArray(), fov_deg: camera.fov, projection_column_major:camera.projectionMatrix.toArray()},
    grasp: controller.grasp ? (controller.grasp.fragmentId ?? 'attached') : null,
    removed_mm3: tissue.removedVolumeMm3, fragments: tissue.fragments.items.size,
    collision_blocked: !!state.collision?.blocked
  };
}

// Keep real samples on a fixed time grid; a late frame consumes one slot, never a backlog.
export class SampleClock {
  constructor(hz) { this.hz = hz; this.start = null; this.next = 0; }
  take(now) {
    this.start ??= now;
    const elapsed = now - this.start;
    const slot = Math.floor((elapsed + Math.min(5, 450 / this.hz)) * this.hz / 1000);
    if (slot < this.next) return null;
    this.next = slot + 1;
    return {slot, t_ms: Math.round(elapsed)};
  }
}

export class EpisodeRecorder {
  constructor({canvas, button, rate, status, download, folder, storage, task, focus, model, snapshot}) {
    Object.assign(this, {canvas, button, rate, status, download, folder, storage, task, focus, model, snapshot});
    this.segment = 0;
    storage.querySelector('[value=file]').disabled=!window.showSaveFilePicker;
    storage.querySelector('[value=folder]').disabled=!window.showDirectoryPicker || !navigator.locks;
    if(!window.showSaveFilePicker)storage.value='zip';
    try{this.sequence=Number(localStorage.getItem('mira-last-trail'))||0;}catch{this.sequence=0;}
    folder.onclick = () => this.chooseFolder();
    storage.onchange = () => {this.file=null;this.show('idle','');};
    this.phase = 'idle';
    button.onclick = () => this.phase === 'recording' ? this.stop('button') : this.start();
    this.show('idle', '');
  }
  async chooseFolder() {
    if (this.phase !== 'idle' || this.picking) return false;
    this.picking=true;
    try {
      if(this.storage.value==='file'){
        this.file=await window.showSaveFilePicker({id:'mira-trail-zip',startIn:'downloads',suggestedName:trailName(this.sequence+1)+'.zip',types:[{description:'训练数据 ZIP',accept:{'application/zip':['.zip']}}]});
      }else{
        this.directory = await window.showDirectoryPicker({mode:'readwrite',id:'mira-trail-folder',startIn:'documents'});
      }
      this.syncControls();
      return true;
    } catch (error) {
      this.status.textContent = this.storage.value==='folder'?'请选择自己新建的普通文件夹，或改用「ZIP 另存为」。':'可重新选择保存位置，或改用「浏览器下载 ZIP」。';
      return false;
    }finally{this.picking=false;}
  }
  syncControls() {
    const busy = this.phase !== 'idle';
    const locked = this.phase === 'starting' || this.phase === 'saving';
    for (const node of [this.rate,this.storage,this.task,this.folder]) if (node.disabled !== busy) node.disabled=busy;
    const hideFolder=this.storage.value==='zip';
    if(this.folder.hidden!==hideFolder)this.folder.hidden=hideFolder;
    const label=this.storage.value==='folder'?(this.directory?.name || '选择文件夹…'):(this.file?.name || '选择保存位置…');
    const caption=(this.storage.value==='folder'?this.directory:this.file)?label+' · 更换':label;
    if(this.folder.textContent!==caption)this.folder.textContent=caption;
    if(this.button.disabled!==locked)this.button.disabled=locked;
  }
  show(phase, message) {
    this.phase = phase;
    this.button.disabled = phase === 'starting' || phase === 'saving';
    this.button.textContent = {idle:'开始记录', starting:'准备中…', recording:'结束并保存', saving:'正在保存…'}[phase];
    this.button.setAttribute('aria-pressed', String(phase === 'recording'));
    this.syncControls();
    this.status.textContent = message;
  }
  async start() {
    if (this.phase !== 'idle') return;
    if (!globalThis.VideoFrame || !globalThis.Worker) {
      this.show('idle', '此浏览器缺少视频编码支持，请用桌面 Chrome 或 Edge 打开。');
      return;
    }
    if (((this.storage.value==='file' && !this.file) || (this.storage.value==='folder' && !this.directory)) && !await this.chooseFolder()) return;
    if (this.phase !== 'idle') return;
    this.segment = 0;
    this.hz = Number(this.rate.value);
    this.clock = new SampleClock(this.hz);
    this.inFlight = 0; this.count = 0; this.lastSecond = -1;
    this.width = this.canvas.width; this.height = this.canvas.height;
    this.show('starting', '正在打开视频编码器…');
    try {
      const worker = new Worker(new URL('./episode-worker.js', import.meta.url), {type:'module'});
      this.worker = worker;
      worker.onerror = event => this.fail(event.message || '编码线程未能启动');
      worker.onmessage = ({data}) => {
        if (worker !== this.worker) return;
        switch (data.type) {
          case 'ready':
            if (this.phase === 'starting') this.show('recording', '正在采集双臂与画面');
            break;
          case 'accepted': this.inFlight--; break;
          case 'failed': this.fail(data.message); break;
          case 'saved':
            if(this.download.hasAttribute('href')){
              URL.revokeObjectURL(this.download.href);
              this.download.removeAttribute('href');
              this.download.hidden=true;
            }
            if(this.storage.value!=='folder'){
              this.sequence=Math.max(this.sequence+1,this.archiveNumber);
              try{this.sequence=Math.max(this.sequence,Number(localStorage.getItem('mira-last-trail'))||0);localStorage.setItem('mira-last-trail',String(this.sequence));}catch{}
              this.file=null;
            }
            if(data.savedFile){
              this.cleanup();this.show('idle','已保存 '+data.savedFile+' · '+data.count+' 帧'+(data.reason==='button'?'':' · '+data.reason));break;
            }
            if (data.directoryName) {
              this.cleanup();
              this.show('idle', (data.reason==='button'?'已保存至 ':'录制中断，请检查 · ') + this.directory.name + '/' + data.directoryName + ' · ' + data.count + ' 帧');
              break;
            }
            this.download.href = URL.createObjectURL(data.blob);
            this.download.download = data.filename;
            this.download.hidden = false;
            this.download.click();
            this.cleanup();
            this.show('idle', (data.saveFailed?'所选位置写入失败，已转为下载 · ':'已生成 ') + data.count + ' 帧 · 实测 ' + data.actualHz + ' Hz' + (data.reason === 'button' ? '' : ' · ' + data.reason));
            break;
        }
      };
      const chosenNumber=this.storage.value==='file'?Number(/^trail(\d+)\.zip$/i.exec(this.file?.name)?.[1]):0;
      this.archiveNumber=Number.isSafeInteger(chosenNumber)&&chosenNumber>0?chosenNumber:this.sequence+1;
      worker.postMessage({type:'start', hz:this.hz, width:this.width, height:this.height,
        parent:this.storage.value==='folder'?this.directory:null,archive:this.storage.value==='file'?this.file:null,
        trail:trailName(this.archiveNumber),instruction:this.task.value.trim(),
        model:this.model(), appEntry:document.querySelector('script[type="module"][src]')?.src.split('/').pop(), jointNames, created:new Date().toISOString()});
      this.focus();
    } catch (error) { this.fail(error.message); }
  }
  frame(now, keys) {
    if (this.phase !== 'recording') return;
    const time = this.clock.take(now);
    if (!time || this.inFlight >= 3) return;
    let frame;
    try {
      let image=this.canvas;
      const scale=Math.min(this.width/image.width,this.height/image.height);
      const w=Math.round(image.width*scale), h=Math.round(image.height*scale);
      const x=Math.floor((this.width-w)/2), y=Math.floor((this.height-h)/2);
      if (image.width!==this.width || image.height!==this.height) {
        this.fit ??= document.createElement('canvas');
        if(this.fit.width!==this.width || this.fit.height!==this.height){this.fit.width=this.width;this.fit.height=this.height;}
        const ctx=this.fit.getContext('2d',{alpha:false});
        ctx.fillStyle='black';ctx.fillRect(0,0,this.width,this.height);ctx.drawImage(image,x,y,w,h);
        image=this.fit;
      }
      const row = {...time, case_id:this.model(),segment:this.segment,image_xywh:[x,y,w,h],...this.snapshot(keys)};
      frame = new VideoFrame(image, {timestamp:time.t_ms * 1000, duration:Math.round(1e6 / this.hz)});
      this.worker.postMessage({type:'frame', frame, row}, [frame]);
      this.count++; this.inFlight++;
      const second = Math.floor(time.t_ms / 1000);
      if (second !== this.lastSecond) {
        this.lastSecond = second;
        this.status.textContent = '录制中 · ' + second + ' 秒 · ' + this.count + ' 帧';
      }
    } catch (error) { frame?.close(); this.stop('画面读取中断 · ' + error.message); }
  }
  stop(reason) {
    if (!['starting','recording'].includes(this.phase)) return;
    if (!this.count && this.phase==='starting') return;
    this.show('saving', '正在写入最后一帧并校验…');
    this.worker.postMessage({type:'stop', reason, slots:this.clock.next});
  }
  cleanup() { this.worker?.terminate(); this.worker = null; }
  fail(message) { this.cleanup(); this.show('idle', '录制未完成 · ' + message); }
}
