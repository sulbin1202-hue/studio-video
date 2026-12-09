// Mở một cửa sổ PowerShell thấy được trên Windows (dùng cho cài đặt, đăng nhập Claude Code).
// Lệnh được mã hóa UTF-16LE base64 (-EncodedCommand) nên không lo dấu ngoặc, dấu cách hay tiếng Việt.
export function encodePowerShell(command) {
  return Buffer.from(String(command), 'utf16le').toString('base64');
}

export function winConsoleCommand(command, title = 'Bin Studio') {
  return `start "${title}" powershell.exe -NoExit -NoProfile -ExecutionPolicy Bypass -EncodedCommand ${encodePowerShell(command)}`;
}
