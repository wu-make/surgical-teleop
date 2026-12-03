const armJoints = ['shoulder_pitch', 'shoulder_roll', 'shoulder_yaw', 'elbow', 'wrist_roll', 'wrist_pitch', 'wrist_yaw'];
export const jointNames = Object.fromEntries(['left', 'right'].map(side => [
  side, armJoints.map(joint => side + '_' + joint + '_joint')
]));

function armState(side, view, state) {
  const tool = state.tools[side], tip = view.assemblies.tools[side];
  return {
    q_rad: jointNames[side].map(name => view._jointByName.get(name).userData.angle),
    tip_m: tip.tipPosition.toArray(), tip_xyzw: tip.tipQuaternion.toArray(),
    target_m: [...tool.position], wrist_rad: [...tool.wrist], jaw_open: tool.jaw,
    ik_error_m: view.armErrors[side]
  };
}

export function episodeSample({sim, view, tissue, controller, demo, assist, keys}) {
  const state = sim.state, camera = view.endoCamera;
  return {
    sim_s: state.elapsed, view: view.mode, selected: state.selected,
    keys: [...keys].sort(), demo: demo.active, paused: state.paused, cutting_enabled: state.cutting,
    boundary_assist: assist, left: armState('left', view, state), right: armState('right', view, state),
    scope: {position_m: camera.position.toArray(), orientation_xyzw: camera.quaternion.toArray(), fov_deg: camera.fov},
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
  constructor({canvas, button, rate, status, download, focus, model, snapshot}) {
    Object.assign(this, {canvas, button, rate, status, download, focus, model, snapshot});
    this.phase = 'idle';
    button.onclick = () => this.phase === 'recording' ? this.stop('button') : this.start();
    this.show('idle', '');
  }
  show(phase, message) {
    this.phase = phase;
    this.button.disabled = phase === 'starting' || phase === 'saving';
    this.button.textContent = {idle:'开始记录', starting:'准备中…', recording:'结束并保存', saving:'正在保存…'}[phase];
    this.button.setAttribute('aria-pressed', String(phase === 'recording'));
    this.rate.disabled = phase !== 'idle';
    this.status.textContent = message;
  }
  start() {
    if (this.phase !== 'idle') return;
    if (!globalThis.VideoFrame || !globalThis.Worker) {
      this.show('idle', '此浏览器缺少视频编码支持，请用桌面 Chrome 或 Edge 打开。');
      return;
    }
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
            if (this.download.hasAttribute('href')) URL.revokeObjectURL(this.download.href);
            this.download.href = URL.createObjectURL(data.blob);
            this.download.download = data.filename;
            this.download.hidden = false;
            this.download.click();
            this.cleanup();
            this.show('idle', '已生成 ' + data.count + ' 帧 · 实测 ' + data.actualHz + ' Hz' + (data.reason === 'button' ? '' : ' · ' + data.reason));
            break;
        }
      };
      worker.postMessage({type:'start', hz:this.hz, width:this.width, height:this.height,
        model:this.model(), appEntry:document.querySelector('script[type="module"][src]')?.src.split('/').pop(), jointNames, created:new Date().toISOString()});
      this.focus();
    } catch (error) { this.fail(error.message); }
  }
  frame(now, keys) {
    if (this.phase !== 'recording') return;
    if (this.canvas.width !== this.width || this.canvas.height !== this.height) {
      this.stop('画幅已改变'); return;
    }
    const time = this.clock.take(now);
    if (!time || this.inFlight >= 3) return;
    let frame;
    try {
      const row = {...time, ...this.snapshot(keys)};
      frame = new VideoFrame(this.canvas, {timestamp:time.t_ms * 1000, duration:Math.round(1e6 / this.hz)});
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
    if (!this.count) { this.cleanup(); this.show('idle', '本次尚未采到画面 · ' + reason); return; }
    this.show('saving', '正在打包视频与轨迹…');
    this.worker.postMessage({type:'stop', reason, slots:this.clock.next});
  }
  cleanup() { this.worker?.terminate(); this.worker = null; }
  fail(message) { this.cleanup(); this.show('idle', '录制未完成 · ' + message); }
}
