// Index + 1 is the stable production role ID. Units in metres.
const seats=[
 ['Minh Anh','Chiến lược',-1.12,0,0,0xf5e9d9,'Brief và định hướng nội dung'],
 ['Tuấn','Footage',-3.3,0,2,0x98b8d5,'Đối chiếu cảnh và nguồn'],
 ['Thảo Vy','Biên kịch',-1.12,2.55,3,0xc5a788,'Kịch bản và lời dẫn'],
 ['Khải','Đạo diễn',-3.3,2.55,4,0x283952,'Shot list và bố cục'],
 ['Gia Hân','Dựng phim',1.12,0,1,0x3f414c,'Timeline và bản dựng'],
 ['Bảo','Âm thanh',3.3,0,5,0xcaba9f,'Lời, nhạc và hiệu ứng'],
 ['Ngọc Mai','Kiểm định',1.12,2.55,6,0x4f6782,'Bằng chứng và kiểm tra lại'],
 ['Long','Xuất bản',3.3,2.55,7,0x202e42,'Lịch kênh và quyền sử dụng']
];
const levels=[['Low',960,20],['Medium',1280,24],['High',1600,30],['Cinematic',1920,60]];
const preferences='bin.office3d.preferences.v1',motionKey='bin.office3d.motion.v1';
// H7-ANIM-01 · Places characters can use. yaw 0 faces +Z. h = seat top in metres.
// Seat targets sit inside furniture: agents walk to `near` on the grid, then step in.
const deskSeat=i=>{const [,,x,z]=seats[i];return {id:'desk'+i,x,z:z-.17,yaw:0,h:.45,near:[x-.5,z-.2],step:[x-.27,z-.17]}};
const SPOTS={
 presenter:{id:'presenter',x:-6.95,z:1.95,yaw:0,stand:true},
 meet:[2.6,3.25,3.9,4.55].flatMap(z=>[-1,1].map(side=>({id:'meet'+z+side,x:-6.95+side*.9,z,yaw:-side*Math.PI/2,h:.43,near:[-6.95+side*1.47,z],step:[-6.95+side*1.2,z]}))),
 water:[{id:'water0',x:4.65,z:-1.45,yaw:Math.PI,stand:true},{id:'water1',x:4.0,z:-1.15,yaw:2.3,stand:true}],
 sofa:[6.04,6.87,7.7].map(x=>({id:'sofa'+x,x,z:.56,yaw:0,h:.6,near:[x,1.35],step:[x,1.04]})),
 libSeat:[6.45,7.55].map(x=>({id:'lib'+x,x,z:5.95,yaw:Math.PI,h:.45,near:[x,6.6],step:[x,6.24]})),
 shelf:[{id:'shelf0',x:5.95,z:4.28,yaw:Math.PI,stand:true},{id:'shelf1',x:8.05,z:4.28,yaw:Math.PI,stand:true}],
 lounge:[{id:'stool',x:5.25,z:2.55,yaw:1.2,h:.49,near:[4.65,2.55],step:[4.95,2.55]}],
 chat:[[-2.1,5.25],[2.3,5.1],[-.1,-2.45],[-6.7,-1.55],[3.2,-2.85]].map(([x,z],k)=>({id:'chat'+k,x,z})),
 wander:[[-6.7,-1.5],[0,4.7],[-2.35,1.8],[2.35,1.8],[3.1,-3.6],[-3.2,-3.6],[-.1,-3.4],[4.2,4.9],[-4.4,5.9],[6.3,-1.25]].map(([x,z],k)=>({id:'walk'+k,x,z}))
};
