// Cầu IPC tối thiểu: renderer chỉ gọi được các kênh đã khai báo, không có Node/fs.
const {contextBridge, ipcRenderer} = require('electron');

const CHANNELS = ['info', 'project:list', 'project:create', 'project:get', 'brief:set', 'sources:add', 'sources:label', 'sources:remove', 'music:set', 'plan:make', 'plan:approve', 'render', 'pick', 'reveal', 'fixtures'];

contextBridge.exposeInMainWorld('subin', {
  call: async (ch, ...a) => {
    if (!CHANNELS.includes(ch)) throw new Error('Kênh không hợp lệ: ' + ch);
    const r = await ipcRenderer.invoke(ch, ...a);
    if (!r.ok) throw new Error(r.error);
    return r.value;
  },
  onProgress: (fn) => ipcRenderer.on('progress', (_e, p) => fn(p)),
});
