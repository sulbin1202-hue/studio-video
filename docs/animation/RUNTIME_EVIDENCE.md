# Bằng chứng nhân viên nạp kỹ năng khi nhận việc

Ngày 23/12/2026. Dự án phim thật "Về nhà là hết buồn", giao 8 việc cho 8 vai qua đúng đường giao việc của app. **Claude được thay bằng AI giả**, không tốn hạn mức. Bảng này chứng minh nội dung gửi đi có kỹ năng và sổ có ghi lại. Nó không chứng minh nhân viên làm phim tốt hơn.

| Vai | Kỹ năng và dấu nội dung ghi trong sổ lượt gọi | Bài học có trong nội dung gửi | Độ dài gửi (ký tự) | SHA-256 nội dung gửi |
|---|---|---|---|---|
| 1. Chiến lược | `storytelling` 1.0.0 `f2237a78e0cc`<br>`prompt-engineering` 1.0.0 `3b05109cab50`<br>hồ sơ: chong v1, vo v1, sep v1 | 6 | 4983 | `2648deb8385cd798` |
| 2. Footage | `character-consistency` 1.0.0 `22053a8fd028`<br>`scene-continuity` 1.0.0 `15b053c7d84e`<br>hồ sơ: chong v1, vo v1, sep v1 | 7 | 5460 | `3c126b643b35a6d5` |
| 3. Biên kịch | `character-acting` 1.0.0 `9067cae6db00`<br>`storytelling` 1.0.0 `f2237a78e0cc`<br>`prompt-engineering` 1.0.0 `3b05109cab50`<br>hồ sơ: chong v1, vo v1, sep v1 | 11 | 6753 | `35e70632493569cc` |
| 4. Đạo diễn | `character-consistency` 1.0.0 `22053a8fd028`<br>`character-acting` 1.0.0 `9067cae6db00`<br>`animation-physics` 1.0.0 `53a1b9be5703`<br>`storytelling` 1.0.0 `f2237a78e0cc`<br>`cinematography` 1.0.0 `d6e2e25cb017`<br>`scene-continuity` 1.0.0 `15b053c7d84e`<br>`prompt-engineering` 1.0.0 `3b05109cab50`<br>`creative-qa` 1.0.0 `19cf31177358`<br>hồ sơ: chong v1, vo v1, sep v1 | 35 | 15489 | `d9c995013ac896b8` |
| 5. Dựng phim | `character-consistency` 1.0.0 `22053a8fd028`<br>`animation-physics` 1.0.0 `53a1b9be5703`<br>`cinematography` 1.0.0 `d6e2e25cb017`<br>`scene-continuity` 1.0.0 `15b053c7d84e`<br>`video-editing` 1.0.0 `d370942f1543`<br>hồ sơ: chong v1, vo v1, sep v1 | 24 | 11083 | `598e248a7e69a189` |
| 6. Âm thanh | `sound-design` 1.0.0 `c1fee10388e1`<br>hồ sơ: chong v1, vo v1, sep v1 | 4 | 3673 | `1a46ce283d568f74` |
| 7. Kiểm định | `character-consistency` 1.0.0 `22053a8fd028`<br>`character-acting` 1.0.0 `9067cae6db00`<br>`animation-physics` 1.0.0 `53a1b9be5703`<br>`video-editing` 1.0.0 `d370942f1543`<br>`sound-design` 1.0.0 `c1fee10388e1`<br>`creative-qa` 1.0.0 `19cf31177358`<br>hồ sơ: chong v1, vo v1, sep v1 | 31 | 12929 | `2989d1c2fc19fbf2` |
| 8. Xuất bản | `character-consistency` 1.0.0 `22053a8fd028`<br>hồ sơ: chong v1, vo v1, sep v1 | 5 | 4495 | `5ccac6d6932d262e` |

## Trích nội dung gửi cho Đạo diễn

Việc: [Phim] Góp ý 793d8179 · cảnh "Về nhà ôm vợ" giây 28.5: Hai nhân vật đang ôm nhau nhưng lông mày xếch, nhìn như đang giận. Hãy tìm nguyên nhân, liệt kê các cảnh khác có cùng bộ phận cần kiểm, rồi đề xuất sửa riêng cảnh này.

```
[AC-05] (Đề xuất, anh chưa xác nhận) Lỗi: Lông mày hai vợ chồng chụm xuống trong cảnh ôm, nhìn như đang giận. Nguyên nhân: Đường lông mày bám mặt cong nên đầu trong trông thấp hơn khi mặt quay nghiêng. Cách sửa: Nâng đầu trong lông mày khi mặt quay nghiêng trong cảnh tình cảm.
## Animation & Physics v1.0.0
Mục tiêu: Cơ thể có xương, có trọng lượng, chạm vào nhau mà không xuyên qua nhau.
Quy trình: Khóa chiều dài bắp tay và cẳng tay. Không với tới thì di chuyển thân, vai, chân. Chân trụ đứng yên trên mặt đất suốt pha chịu lực. Dựng các điểm tiếp xúc trước (tay trên áo, tay trên phím, chân trên sàn), rồi giải khớp ngược lại. Đo khoảng cách tay với tay, tay với đầu, tay với thân trên TỪNG khung
```

Test tự động giữ hành vi này: `test/animation.test.mjs`, ca "vòng góp ý trọn vẹn".
