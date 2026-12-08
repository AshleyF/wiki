import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { DRUM_SAMPLE_CATALOG_URL as libraryUrl } from '../shared/drum-sample-catalog.js';
import { chooseWeightedVariant, conformSampleBufferChannels, DRUM_MANIFEST_FETCH_OPTIONS, DrumSampleKit, findKitDefinition, listKitDefinitions, playbackKitGain, playbackVelocityGain, pushOrderedVelocities, velocityFromStrength, velocityFromStrengthProfile } from './drum-sample-kit.js';

assert.deepEqual(DRUM_MANIFEST_FETCH_OPTIONS, { cache: 'no-store' });

assert.equal(velocityFromStrength(1), 82);
assert.equal(velocityFromStrength(0.35), 29);
assert.equal(velocityFromStrength(3), 127);
assert.equal(velocityFromStrength(0), 1);
assert.equal(velocityFromStrengthProfile(0.35), 16);
assert.equal(velocityFromStrengthProfile(1), 64);
assert.equal(velocityFromStrengthProfile(3), 111);
assert.equal(velocityFromStrengthProfile(0.55), 31);
assert.deepEqual(pushOrderedVelocities([16, 64, 111], 1, 10), [9, 10, 111]);
assert.deepEqual(pushOrderedVelocities([16, 64, 111], 1, 120), [16, 120, 121]);
assert.deepEqual(pushOrderedVelocities([16, 64, 111], 0, 127), [125, 126, 127]);
assert.deepEqual(pushOrderedVelocities([16, 64, 111], 2, 1), [1, 2, 3]);

const variants = [
  { sample_id: 'a', weight: 0.9 },
  { sample_id: 'b', weight: 0.1 }
];
assert.equal(chooseWeightedVariant(variants, '', () => 0).sample_id, 'a');
assert.equal(chooseWeightedVariant(variants, 'a', () => 0).sample_id, 'b');
assert.equal(chooseWeightedVariant([{ sample_id: 'a', weight: 1 }], 'a', () => 0).sample_id, 'a');
assert.equal(playbackVelocityGain({},16),1);
const expandedDynamics = { gain:{ low_velocity_expansion:{ reference_velocity:64,minimum_gain_db:-12 } } };
assert.ok(Math.abs(playbackVelocityGain(expandedDynamics,1)-(10**(-12/20))) < 1e-12);
assert.ok(playbackVelocityGain(expandedDynamics,16) < 0.36);
assert.equal(playbackVelocityGain(expandedDynamics,64),1);
assert.equal(playbackVelocityGain(expandedDynamics,111),1);
assert.equal(playbackKitGain({}),1);
assert.ok(Math.abs(playbackKitGain({ gain:{ playback_gain_db:20 } })-10) < 1e-12);
assert.ok(Math.abs(playbackKitGain({ gain:{ playback_gain_db:-6 } })-(10**(-6/20))) < 1e-12);

const quietChannel = new Float32Array([0, 0.01, 0]);
const signalChannel = new Float32Array([0.2, -0.5, 0.1]);
const stereoBuffer = {
  numberOfChannels: 2,
  length: signalChannel.length,
  sampleRate: 48000,
  getChannelData: channel => [quietChannel, signalChannel][channel]
};
let renderedMonoData;
const channelContext = {
  createBuffer(channels, length, sampleRate) {
    assert.deepEqual([channels, length, sampleRate], [1, signalChannel.length, 48000]);
    renderedMonoData = new Float32Array(length);
    return {
      numberOfChannels: channels,
      length,
      sampleRate,
      copyToChannel(data) { renderedMonoData.set(data); }
    };
  }
};
const conformedMono = conformSampleBufferChannels(channelContext, stereoBuffer, {
  channel_count: 1,
  channel_layout: 'mono'
});
assert.equal(conformedMono.numberOfChannels, 1);
assert.deepEqual([...renderedMonoData], [...signalChannel]);
assert.equal(conformSampleBufferChannels(channelContext, stereoBuffer, { channel_count: 2 }), stereoBuffer);

const timedKit = new DrumSampleKit(new URL('file:///timed-kit.json'), { random: () => 0 });
timedKit.manifest = { gain:{ playback_gain_db:6 } };
timedKit.sampleById.set('timed-sample', { playback_offset_seconds: 0.125 });
timedKit.variantsByVelocity.set(82, [{ sample_id: 'timed-sample', gain_linear: 0.75, weight: 1 }]);
timedKit.buffers.set('timed-sample', { duration: 1 });
let scheduledStart;
let scheduledGain;
const fakeSource = {
  connect() {},
  start(...args) { scheduledStart = args; }
};
const fakeGain = {
  gain: { setValueAtTime(...args) { scheduledGain = args; } },
  connect() { return this; }
};
const fakeContext = {
  destination: {},
  createBufferSource: () => fakeSource,
  createGain: () => fakeGain
};
timedKit.schedule(fakeContext, { velocity: 82, time: 2 });
assert.deepEqual(scheduledStart, [2, 0.125]);
assert.ok(Math.abs(scheduledGain[0]-(0.75*(10**(6/20)))) < 1e-12);
assert.equal(scheduledGain[1],2);

const library = JSON.parse(await readFile(libraryUrl, 'utf8'));
assert.equal(library.schema, 'drum-sample-library/1');
const blackBeauty = findKitDefinition(library, { kitId: 'ludwig-black-beauty-snare-center' });
assert.equal(blackBeauty.drum.manufacturer, 'Ludwig');
assert.equal(blackBeauty.drum.model, 'Black Beauty');
assert.equal(blackBeauty.name, 'center');
assert.equal(findKitDefinition(library, { kitId: 'missing-kit' }), null);
const centerSnareKits = listKitDefinitions(library, { instrument: 'snare', articulation: 'center' });
assert.ok(centerSnareKits.some(entry => entry.kit_id === 'ludwig-black-beauty-snare-center'));
assert.ok(centerSnareKits.some(entry => entry.kit_id === 'gretsch-solid-aluminum-snare-center'));
const selectableSnareSounds = listKitDefinitions(library, { midiNote: 38 });
assert.ok(selectableSnareSounds.some(entry => entry.kit_id === 'evans-practice-pad-center'));

for (const drum of library.drums) {
  for (const articulation of drum.articulations) {
    const manifestUrl = new URL(articulation.manifest, libraryUrl);
    const manifest = JSON.parse(await readFile(manifestUrl, 'utf8'));
    const wavManifest = JSON.parse(await readFile(new URL(`./assets/drums/${articulation.manifest}`, import.meta.url), 'utf8'));
    assert.equal(manifest.schema, 'drum-sample-kit/1');
    assert.equal(manifest.kit_id, articulation.kit_id);
    assert.deepEqual(manifest.velocities, wavManifest.velocities);
    assert.deepEqual(manifest.gain, wavManifest.gain);
    const timing = kit => kit.samples.map(sample => [sample.id, sample.playback_offset_seconds, sample.attack_peak_seconds]);
    assert.deepEqual(timing(manifest), timing(wavManifest));
    assert.match(manifest.audition.file, /\.m4a$/);
    await access(new URL(manifest.audition.file, manifestUrl));
    assert.equal(manifest.velocities.length, 127);
    assert.deepEqual(manifest.velocities.map(entry => entry.velocity), Array.from({ length: 127 }, (_, index) => index + 1));
    const sampleIds = new Set(manifest.samples.map(sample => sample.id));
    await Promise.all(manifest.samples.map(sample => access(new URL(sample.file, manifestUrl))));
    manifest.samples.forEach(sample => {
      assert.match(sample.file, /\.m4a$/);
      assert.ok(Number.isFinite(sample.playback_offset_seconds), `${sample.id} has a playback offset`);
      assert.ok(sample.playback_offset_seconds >= 0, `${sample.id} has a nonnegative playback offset`);
      assert.ok(Number.isFinite(sample.attack_peak_seconds), `${sample.id} has an attack peak`);
      assert.ok(sample.attack_peak_seconds >= sample.playback_offset_seconds, `${sample.id} peak follows its playback offset`);
      if (manifest.audio?.channel_count) {
        assert.equal(sample.channel_count, manifest.audio.channel_count, `${sample.id} matches the kit channel count`);
        assert.equal(sample.channel_layout, manifest.audio.channel_layout, `${sample.id} matches the kit channel layout`);
      }
    });
    manifest.velocities.forEach(entry => {
      assert.ok(entry.variants.length > 0, `${manifest.kit_id} velocity ${entry.velocity} has variants`);
      entry.variants.forEach(variant => {
        assert.ok(sampleIds.has(variant.sample_id), `${variant.sample_id} exists`);
        assert.ok(variant.gain_linear > 0, `${variant.sample_id} has positive gain`);
      });
    });
    if (manifest.selection.neighbor_diversification) {
      const samplesById = new Map(manifest.samples.map(sample => [sample.id, sample]));
      manifest.velocities.forEach(entry => {
        // Sparse captures may have fewer neighbors; playback only requires a nonempty mapping.
        assert.equal(new Set(entry.variants.map(variant => variant.sample_id)).size, entry.variants.length);
        assert.ok(Math.abs(entry.variants.reduce((sum, variant) => sum + variant.weight, 0) - 1) < 1e-6);
        entry.variants.forEach(variant => {
          const sample = samplesById.get(variant.sample_id);
          assert.ok(['observed', 'neighbor'].includes(variant.mapping_origin));
          assert.ok(Math.abs(variant.source_velocity - entry.velocity) <= manifest.selection.variant_window);
          const wavSample = wavManifest.samples.find(item => item.id === sample.id);
          const maximumPeak = Math.max(-manifest.gain.minimum_peak_headroom_db, wavSample.peak_dbfs + variant.gain_db);
          assert.ok(sample.peak_dbfs + variant.gain_db <= maximumPeak + 1e-4);
        });
      });
    }
    if (manifest.kit_id === 'evans-practice-pad-center') {
      assert.deepEqual(manifest.gain.low_velocity_expansion.reference_velocity,64);
      assert.equal(manifest.gain.low_velocity_expansion.minimum_gain_db,-12);
      const samplesById = new Map(manifest.samples.map(sample => [sample.id, sample]));
      const mappedSampleIds = new Set();
      manifest.velocities.forEach(entry => {
        assert.equal(entry.variants.length, 7, `Evans velocity ${entry.velocity} has seven variants`);
        entry.variants.forEach(variant => {
          const sample = samplesById.get(variant.sample_id);
          mappedSampleIds.add(variant.sample_id);
          assert.ok(Math.abs(variant.source_velocity - entry.velocity) <= manifest.selection.variant_window);
          assert.ok(sample.peak_dbfs + variant.gain_db <= -manifest.gain.minimum_peak_headroom_db);
        });
      });
      assert.equal(mappedSampleIds.size, manifest.samples.length, 'every Evans recording contributes to a velocity mapping');
    }
  }
}

console.log('drum-sample-kit tests passed');
