import {nextAction} from './episode-action.js';
import {createTrail} from './episode-destination.js';
import {BufferTarget, StreamTarget, Output, Mp4OutputFormat, WebMOutputFormat, VideoSampleSource, VideoSample, canEncodeVideo} from 'mediabunny';
import {downloadZip} from 'client-zip';

let session, output, source, filename, codec, count = 0, chain = Promise.resolve(), failed = false;
const packets = new Set(), timestamps = [], lines = [];
const sceneSegments=[];
let directory, trackWriter, previous, bytesWritten=0, lastFlush=0;
let stagingRoot;
async function discardStaging(){
  if(stagingRoot && directory)await stagingRoot.removeEntry(directory.name,{recursive:true}).catch(()=>{});
}
const utf8=new TextEncoder();
async function writeManifest(value) {
  const handle=await directory.getFileHandle('manifest.json',{create:true});
  const stream=await handle.createWritable();
  try { await stream.write(JSON.stringify(value,null,2)); await stream.close(); }
  catch(error) { await stream.abort().catch(()=>{}); throw error; }
}
async function flushTrack() {
  if (!trackWriter || !lines.length) return;
  const data=utf8.encode(lines.join(''));
  await trackWriter.write(data); bytesWritten+=data.byteLength; lines.length=0;
}
async function writeRow(row, next) {
  row.action=nextAction(row,next);
  const last=sceneSegments.at(-1);
  if(last && last.segment===row.segment && last.case_id===row.case_id && last.view===row.view){
    last.last_frame=row.frame_index;
  }else{
    sceneSegments.push({case_id:row.case_id,segment:row.segment,view:row.view,first_frame:row.frame_index,last_frame:row.frame_index});
  }
  lines.push(JSON.stringify(row)+'\n');
  if(trackWriter && (row.frame_index===0 || row.t_ms-lastFlush>=250)) {
    await flushTrack(); lastFlush=row.t_ms;
  }
}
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
  let target;
  if(session.parent)directory=await createTrail(session.parent);
  else if(session.archive && navigator.storage?.getDirectory){
    stagingRoot=await navigator.storage.getDirectory();
    directory=await stagingRoot.getDirectoryHandle('mira-recording-'+crypto.randomUUID(),{create:true});
  }
  if(directory) {
    await writeManifest({schema:'mira.episode.v2',status:'recording',created_utc:session.created});
    const track=await directory.getFileHandle('trajectory.jsonl',{create:true});
    trackWriter=await track.createWritable();
    const video=await directory.getFileHandle(filename,{create:true});
    target=new StreamTarget(await video.createWritable());
  } else target=new BufferTarget();
  // Both filesystem and buffer targets support seeking. A single MP4 sample
  // table preserves irregular presentation intervals across scene changes.
  output = new Output({target, format:codec === 'avc' ? new Mp4OutputFormat({fastStart:false}) : new WebMOutputFormat()});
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
    if(previous) await writeRow(previous,row);
    previous={frame_index:count++, ...row};
    self.postMessage({type:'accepted'});
  } finally { sample.close(); frame.close(); }
}

async function finish({reason, slots}) {
  if (!count) throw new Error('尚未采到视频帧，请重新开始。');
  await writeRow(previous,null); previous=null;
  if(trackWriter){await flushTrack();await trackWriter.close();trackWriter=null;}
  source.close();
  await output.finalize();
  if (packets.size !== count || !timestamps.every(time => packets.has(time))) {
    throw new Error('编码后帧与轨迹时间戳不一致，无法生成同步数据包。');
  }
  const last = timestamps.at(-1);
  const actualHz = last ? Number(((count - 1) * 1000 / last).toFixed(2)) : null;
  const caseIds=[...new Set(sceneSegments.map(s=>s.case_id))];
  const meta = {
    schema:'mira.episode.v2', status:reason==='button'?'complete':'interrupted',
    instruction:session.instruction || '在仿真场景中用双臂操作组织。',
    instruction_source:session.instruction?'operator':'generic-default',
    simulator:'https://github.com/wu-make/surgical-teleop',
    app_entry:session.appEntry, asset_credits:'https://wu-make.github.io/surgical-teleop/assets/ATTRIBUTION.md',
    created_utc:session.created, initial_case_id:session.model, case_id:caseIds.length===1?caseIds[0]:'mixed',
    case_ids:caseIds,scene_segments:sceneSegments,requested_hz:session.hz,
    actual_hz:actualHz, samples:count, skipped_slots:slots-count, last_sample_ms:last, stop_reason:reason,
    video:{file:filename, codec, width:session.width, height:session.height, content:'Rendered scene with both views, without HTML controls or audio.'},
    joint_names:session.jointNames, frame:'Three.js right-handed world, +Y up. Camera looks along local -Z.',
    units:{q_rad:'G1 simulated joint angles in radians, ordered by joint_names for each arm',tip_m:'rendered instrument tip world position in metres',
      tip_xyzw:'rendered tip world quaternion, x y z w',target_m:'commanded tool position in world metres',
      wrist_rad:'commanded pitch, yaw, roll in radians',jaw_open:'0 closed, 1 open',ik_error_m:'hand coupling position error in metres'},
    timing:'Rows in presentation order. Align the first video PTS with the first t_ms and compare elapsed milliseconds for all subsequent frames. slot is the zero-based nominal sample slot. Gaps are not interpolated. sim_s is the simulator clock and can pause or reset.',
    action_space:{arms:'14 absolute simulated tool setpoints; left then right, each [world x,y,z metres, wrist pitch,yaw,roll radians, jaw_open 0..1].',scope:'Next [insertion metres, yaw, pitch, roll radians, FOV degrees].',alignment:'action is the next applied setpoint paired with the current image. Null at the final sample, a pause, missing slot or scene discontinuity.'},
    image_geometry:'image_xywh is the fitted composite frame in output pixels; inset_xywh_normalized describes the second view inside it, origin top left. The scope projection matrix is column-major OpenGL; the inset occludes part of the main view.',
    actions:'keys are the effective motion controls on this update (KeyboardEvent.code, also for panel holds). selected identifies the controlled tool. demo marks automated motion.',
    grasp:'null for free, attached for native tissue, otherwise the ID of the grasped specimen'
  };
  let video,track;
  if(directory) {
    video=await (await directory.getFileHandle(filename)).getFile();
    track=await (await directory.getFileHandle('trajectory.jsonl')).getFile();
    if(!video.size || track.size!==bytesWritten)throw new Error('目录内的文件长度与写入记录不符。');
    meta.file_bytes={[filename]:video.size,'trajectory.jsonl':track.size};
    if(session.parent){
      await writeManifest(meta);
      self.postMessage({type:'saved', directoryName:directory.name, count, actualHz:actualHz??'—', reason});
      return;
    }
  }
  const prefix=session.trail+'/';
  const files=[
    {name:prefix+'manifest.json',input:JSON.stringify(meta,null,2)},
    {name:prefix+'trajectory.jsonl',input:track??new Blob(lines)},
    {name:prefix+filename,input:video??new Blob([output.target.buffer])}
  ];
  if(session.archive){
    try{
      await downloadZip(files).body.pipeTo(await session.archive.createWritable());
      await discardStaging();
      self.postMessage({type:'saved',savedFile:session.archive.name,count,reason});return;
    }catch{/* Keep the finished recording available through a normal download. */}
  }
  const blob=await downloadZip(files).blob();
  await discardStaging();
  self.postMessage({type:'saved',blob,count,actualHz:actualHz??'—',reason,filename:session.trail+'.zip',saveFailed:!!session.archive});
}

self.onmessage = ({data}) => {
  chain = chain.then(async () => {
    if (failed) { data.frame?.close(); return; }
    if (data.type === 'start') await start(data);
    else if (data.type === 'frame') await append(data);
    else if (data.type === 'stop') await finish(data);
  }).catch(async error => {
    failed = true;
    if(directory) {
      await trackWriter?.abort().catch(()=>{});
      await output?.cancel().catch(()=>{});
      await writeManifest({schema:'mira.episode.v2',status:'incomplete',samples_received:count,error:error.message}).catch(()=>{});
      await discardStaging();
    }
    self.postMessage({type:'failed',message:error.message || String(error)});
  });
};
