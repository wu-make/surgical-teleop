import test from 'node:test';
import assert from 'node:assert/strict';
import {nextAction} from '../src/episode-action.js';
import {jointNames, SampleClock} from '../src/episode-recorder.js';
import {createTrail} from '../src/episode-destination.js';

test('two simultaneous recordings reserve distinct directories after existing files and folders',async()=>{
  const names=new Set(['trail01','Trail08','notes','trail09.zip']);
  const parent={keys:()=>names.keys(),getDirectoryHandle:async(name,{create})=>{
    assert.equal(create,true);assert.equal(names.has(name),false);names.add(name);return name;
  }};
  let tail=Promise.resolve();
  const locks={request:(key,fn)=>{assert.equal(key,'mira-create-trail');tail=tail.then(fn);return tail;}};
  assert.deepEqual(await Promise.all([createTrail(parent,locks),createTrail(parent,locks)]),['trail09','trail10']);
});

test('learning pairs use the next setpoint and never bridge a missed slot or reset', () => {
  const arm={target_m:[1,2,3],wrist_rad:[.1,.2,.3],jaw_open:.5};
  const a={slot:0,t_ms:0,sim_s:1,case_id:'liver',segment:0};
  const b={...a,slot:1,t_ms:34,sim_s:1.03,left:arm,right:arm,scope:{command:[.09,0,0,0,55],follow:true}};
  assert.deepEqual(nextAction(a,b).arms,[1,2,3,.1,.2,.3,.5,1,2,3,.1,.2,.3,.5]);
  for(const change of [{segment:1},{slot:2},{paused:true},{case_id:'pelvis'},{sim_s:0},{view:'overview'}])
    assert.equal(nextAction(a,{...b,...change}),null);
  assert.equal(nextAction(a,null),null);
});
test('each G1 arm exports the seven named joints in proximal to distal order', () => {
  for (const side of ['left','right']) {
    assert.equal(new Set(jointNames[side]).size, 7);
    assert.equal(jointNames[side][0], side+'_shoulder_pitch_joint');
    assert.equal(jointNames[side][6], side+'_wrist_yaw_joint');
  }
});

test('recording uses elapsed presentation time and leaves late slots empty', () => {
  const clock = new SampleClock(20);
  assert.deepEqual(clock.take(7800), {slot:0,t_ms:0});
  assert.equal(clock.take(7814), null);
  assert.deepEqual(clock.take(7852), {slot:1,t_ms:52});
  assert.deepEqual(clock.take(8021), {slot:4,t_ms:221});
  assert.equal(clock.take(8022), null);
});

test('a slightly early compositor frame is retained at 60 Hz', () => {
  const clock = new SampleClock(60);
  assert.deepEqual([0,16,34,49,66,83,101].map(t=>clock.take(t)?.slot),[0,1,2,3,4,5,6]);
});
