// Danh sách loại job được phép (whitelist). Client chỉ chọn được loại job ở đây, không gửi lệnh shell.
import {systemProbe, nvencCheck} from './system.mjs';
import {renderSample} from './render-sample.mjs';
import {renderScenes} from './scenes.mjs';
import {makeQaVideo} from './qa-video.mjs';
import {benchmarkJob} from './benchmark.mjs';
import {mediaAnalyze, musicAnalyze, visionRecognize, productionRender} from './production.mjs';

export function createWorkers(getQueue) {
  return {
    'system.probe': systemProbe,
    'gpu.nvenc-check': nvencCheck,
    'render.sample': renderSample,
    'render.scenes': renderScenes,
    'qa.video': makeQaVideo(getQueue),
    'benchmark.run': benchmarkJob,
    'media.analyze': mediaAnalyze,
    'music.analyze': musicAnalyze,
    'vision.recognize': visionRecognize,
    'production.render': productionRender,
  };
}
