// H7-ANIM-01 · Wardrobe and fur for the eight hamsters (index = role - 1).
// fur: main coat, light: muzzle/cheek/belly, ear: inner ear, eye: iris tint.
// jacket/shirt/pants/shoes + accent; extras are accessories added by models.js.
const looks=[
 {fur:0xd9a24e,light:0xfbefdc,ear:0xf1aaa6,jacket:0x2d3f5c,shirt:0xfdfaf3,pants:0x343a46,shoes:0x5a3726,accent:0xe0785a,
  extras:['scarf','roundGlasses','pocketSquare'],note:'Áo blazer navy, khăn lụa san hô, kính tròn'},
 {fur:0x9a6a43,light:0xf3e1c6,ear:0xe9a39c,jacket:0x5d7f9e,shirt:0xe9e6df,pants:0x2f3540,shoes:0x23262c,accent:0xd9a441,
  extras:['cap','strap'],note:'Áo khoác denim, mũ lưỡi trai, dây máy ảnh'},
 {fur:0xf6f1e8,light:0xffffff,ear:0xf5b2b4,jacket:0xc9a47c,shirt:0xfff8ef,pants:0x5b4a3e,shoes:0x7a4e35,accent:0xe58aa0,
  extras:['cardigan','flowerClip','penEar'],note:'Cardigan be, kẹp hoa, bút sau tai'},
 {fur:0x8f969e,light:0xe8eaec,ear:0xe7a7a6,jacket:0x1f2633,shirt:0x1f2633,pants:0x2a2f38,shoes:0x15171b,accent:0xb23b3b,
  extras:['beret','turtleneck'],note:'Áo cổ lọ đen, mũ nồi đỏ'},
 {fur:0xe8873f,light:0xfdeedd,ear:0xf0a29c,jacket:0x3b3f48,shirt:0xf2c14e,pants:0x2b2e35,shoes:0xf4f4f4,accent:0xf2c14e,
  extras:['headphones','watch'],note:'Blazer than, sơ mi vàng, tai nghe'},
 {fur:0xead3a8,light:0xfffaf0,ear:0xf2b0ab,jacket:0xb9a68a,shirt:0xb9d3ea,pants:0x4a4f58,shoes:0x6b4a33,accent:0x3e6fa3,
  extras:['vest','bigHeadphonesNeck','bowtie'],note:'Gile be, sơ mi xanh nhạt, nơ'},
 {fur:0x3f4148,light:0xf7f5f0,ear:0xd99a9a,jacket:0x4c6a8c,shirt:0xffffff,pants:0x333845,shoes:0x2a1f1a,accent:0x2f9e8f,
  extras:['squareGlasses','lanyard'],note:'Blazer xanh đá, kính vuông, thẻ kiểm định'},
 {fur:0x6a442f,light:0xf0dcc4,ear:0xe49c93,jacket:0x223450,shirt:0xffffff,pants:0x223450,shoes:0x3b2418,accent:0xc9a24a,
  extras:['vest','bowtie','watch'],note:'Gile navy, nơ vàng, đồng hồ'}
];
