// H7-HAMSTER-02 · Coat and accessories of the eight hamsters (index = role - 1).
// Coats follow real hamster varieties from bin's reference photos (2026-12-16):
// fur = back, light = belly/chest, cheek = cheek pouches and muzzle, earFur = outer ear,
// ear = inner ear skin, skin = paws/feet/nose. pattern: 'stripe' = dorsal stripe (dwarf),
// 'flash' = dark cheek flashes (agouti Syrian). extras = small accessories only, so the fur stays visible.
const looks=[
 {fur:0xd59a52,light:0xfbf1e2,cheek:0xfdf6ec,earFur:0x9a7a60,ear:0xe9a3a0,skin:0xf0b4b0,dark:0x8a5f3a,accent:0xe0785a,
  pattern:[],extras:['roundGlasses','scarf'],note:'Hamster Syrian vàng, kính tròn, khăn san hô'},
 {fur:0x9c6c47,light:0xf1e3cd,cheek:0xf6ead8,earFur:0x5b4636,ear:0xdd9a95,skin:0xeaa9a4,dark:0x4a3528,accent:0xd9a441,
  pattern:['flash'],extras:['cap','strap'],note:'Hamster agouti nâu, mũ lưỡi trai, dây máy ảnh'},
 {fur:0xf0e2c8,light:0xfffbf3,cheek:0xfffcf6,earFur:0xd8c0a4,ear:0xf2b0b2,skin:0xf4bcbc,dark:0xc9ad8c,accent:0xe58aa0,
  pattern:[],extras:['flowerClip','penEar'],note:'Hamster kem, kẹp hoa, bút sau tai'},
 {fur:0x8d9098,light:0xf4f3f1,cheek:0xfafafa,earFur:0x5d6068,ear:0xe2a6a6,skin:0xeeb2b0,dark:0x45474e,accent:0xb23b3b,
  pattern:['stripe'],extras:['beret'],note:'Hamster Winter White xám, sọc lưng, mũ nồi đỏ'},
 {fur:0xdc8a45,light:0xfcf0e2,cheek:0xfef7ee,earFur:0x8c5a38,ear:0xeca09a,skin:0xf0aea8,dark:0x9a5a2c,accent:0xf2c14e,
  pattern:[],extras:['headphones'],note:'Hamster cam quế, tai nghe'},
 {fur:0xe6d0a6,light:0xfffaf1,cheek:0xfffcf5,earFur:0xb39a7c,ear:0xefaeaa,skin:0xf2b6b2,dark:0xb49b78,accent:0x3e6fa3,
  pattern:['stripe'],extras:['bigHeadphonesNeck','bowtie'],note:'Hamster ngọc trai, sọc lưng nhạt, nơ xanh'},
 {fur:0x4a4b52,light:0xf2f0ec,cheek:0xf6f4f0,earFur:0x2f3036,ear:0xd99a9a,skin:0xe2a8a6,dark:0x26272c,accent:0x2f9e8f,
  pattern:[],extras:['squareGlasses','lanyard'],note:'Hamster đen bụng trắng, kính vuông, thẻ kiểm định'},
 {fur:0x75503a,light:0xf0dfc8,cheek:0xf5e8d6,earFur:0x4a3226,ear:0xdc9890,skin:0xe6a8a0,dark:0x3e2a1f,accent:0xc9a24a,
  pattern:['flash'],extras:['bowtie'],note:'Hamster socola, nơ vàng'}
];
