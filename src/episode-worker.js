import {BufferTarget, Output, Mp4OutputFormat, WebMOutputFormat, VideoSampleSource, VideoSample, canEncodeVideo} from 'mediabunny';
import {downloadZip} from 'client-zip';

let session, output, source, filename, codec, count = 0, chain = Promise.resolve(), failed = false;
const packets = new Set(), timestamps = [], lines = [];
async function start(message) {
  session = message;
  const {width, height, hz} = session;
  const bitrate = Math.round(Math.max(2e6, Math.min(30e6, width * height * hz * .18)));
  for (const candidate of ['avc','vp8','vp9']) {
    if (await canEncodeVideo(candidate, {width, height, frameRate:hz, bitrate, latencyMode:'quality'})) {
      codec = candidate; break;
    }
  }
  if (!codec) throw new Error('当前浏览器无法编码此画幅，请试用桌面 Chrome 或 Edge。');
  filename = codec === 'avc' ? 'scene.mp4' : 'scene.webm';
  output = new Output({target:new BufferTarget(), format:codec === 'avc' ? new Mp4OutputFormat() : new WebMOutputFormat()});
  source = new VideoSampleSource({codec, bitrate, latencyMode:'quality', keyFrameInterval:2,
    onEncodedPacket: packet => packets.add(Math.round(packet.timestamp * 1000))});
  output.addVideoTrack(source);
  await output.start();
  self.postMessage({type:'ready'});
}

async function append({frame, row}) {
  const sample = new VideoSample(frame);
  try {
    await source.add(sample);
    timestamps.push(row.t_ms);
    lines.push(JSON.stringify({frame_index:count++, ...row})+'\n');
    self.postMessage({type:'accepted'});
  } finally { sample.close(); frame.close(); }
}

async function finish({reason, slots}) {
  source.close();
  await output.finalize();
  if (packets.size !== count || !timestamps.every(time => packets.has(time))) {
    throw new Error('编码后帧与轨迹时间戳不一致，无法生成同步数据包。');
  }
  const last = timestamps.at(-1);
  const actualHz = last ? Number(((count - 1) * 1000 / last).toFixed(2)) : null;
  const meta = {
    schema:'mira.episode.v1', simulator:'https://github.com/wu-make/surgical-teleop',
    app_entry:session.appEntry, asset_credits:'https://wu-make.github.io/surgical-teleop/assets/ATTRIBUTION.md',
    created_utc:session.created, case_id:session.model, requested_hz:session.hz,
    actual_hz:actualHz, samples:count, skipped_slots:slots-count, last_sample_ms:last, stop_reason:reason,
    video:{file:filename, codec, width:session.width, height:session.height, content:'Rendered scene with both views, without HTML controls or audio.'},
    joint_names:session.jointNames, frame:'Three.js right-handed world, +Y up. Camera looks along local -Z.',
    units:{q_rad:'G1 simulated joint angles in radians, ordered by joint_names for each arm',tip_m:'rendered instrument tip world position in metres',
      tip_xyzw:'rendered tip world quaternion, x y z w',target_m:'commanded tool position in world metres',
      wrist_rad:'commanded pitch, yaw, roll in radians',jaw_open:'0 closed, 1 open',ik_error_m:'hand coupling position error in metres'},
    timing:'Rows in presentation order. Video frame PTS in milliseconds equals t_ms. slot is the zero-based nominal sample slot. Gaps are not interpolated. sim_s is the simulator clock and can pause or reset.',
    actions:'keys are the effective motion controls on this update (KeyboardEvent.code, also for panel holds). selected identifies the controlled tool. demo marks automated motion.',
    grasp:'null for free, attached for native tissue, otherwise the ID of the grasped specimen'
  };
  const blob = await downloadZip([
    {name:'manifest.json',input:JSON.stringify(meta,null,2)},
    {name:'trajectory.jsonl',input:new Blob(lines)},
    {name:filename,input:new Blob([output.target.buffer])}
  ]).blob();
  self.postMessage({type:'saved', blob, count, actualHz:actualHz??'—', reason,
    filename:'mira-'+session.model+'-'+session.created.replace(/[:.]/g,'-')+'.zip'});
}

self.onmessage = ({data}) => {
  chain = chain.then(async () => {
    if (failed) { data.frame?.close(); return; }
    if (data.type === 'start') await start(data);
    else if (data.type === 'frame') await append(data);
    else if (data.type === 'stop') await finish(data);
  }).catch(error => {
    failed = true;
    self.postMessage({type:'failed',message:error.message || String(error)});
  });
};
