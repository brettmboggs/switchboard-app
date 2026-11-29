// Which of the local agent's steps wait for a yes (bin/localagent.mjs; asked
// Nov 15 2026: "ask only for risky ones"). Everything else runs straight away.
//
// Risky is what is hard to take back on this computer or a device plugged
// into it: running as the administrator, writing firmware or a disk, deleting
// in bulk, changing how the system runs, and writing files outside the home
// folder. The check reads the whole command, so the same words inside an ssh
// or adb command to a device count too. It is a net for honest mistakes, not
// a sandbox: a determined command can always hide what it does.
// Pure functions, so test/agentrisk.test.js can hold every rule to account.
import { homedir, tmpdir } from 'node:os';
import { resolve, sep } from 'node:path';

// [kind, what it is in words, pattern]. The kind is what "don't ask again" remembers.
const RULES = [
  ['admin', 'runs as the administrator', /(^|[;&|(`'"]|\$\()\s*(sudo|doas|pkexec|su)(\s|$)/],
  ['flash', 'writes firmware to a device', /\bfastboot\b[^;&|]*\s(flash|flashall|flashing|erase|format|oem|update|-w)\b/],
  ['flash', 'writes firmware to a device', /\besptool(\.py)?\b[^;&|]*\b(write[_-]flash|erase[_-]flash|erase[_-]region|write[_-]mem|burn[_-]efuse)\b|\bespefuse(\.py)?\b[^;&|]*\bburn/],
  ['flash', 'writes firmware to a device', /\b(avrdude\b[^;&|]*-U\s*\S*:w|flashrom\b[^;&|]*\s(-w|--write|-E|--erase)\b|dfu-util\b[^;&|]*\s(-D|--download)\b|heimdall\s+flash|st-flash\s+(write|erase)|picotool\s+load|openocd\b[^;&|]*\b(program|flash\s+write|flash\s+erase)|sysupgrade\b|\bmtd\s+(-r\s+)?(write|erase)|nandwrite\b|flash_erase(all)?\b|\bfwupdmgr\s+(install|update))\b/],
  ['flash', 'writes firmware to a device', /\badb\b[^;&|]*\s(sideload|install-multiple|disable-verity)\b|\badb\b[^;&|]*\bshell\b[^;&|]*\b(dd|mkfs\S*|rm\s+-\S*[rf])\b/],
  ['disk', 'writes straight to a disk', /(^|[\s;&|(])(dd|mkfs(\.\w+)?|fdisk|gdisk|sgdisk|cfdisk|parted|sfdisk|wipefs|mkswap|cryptsetup|blkdiscard|badblocks\s+-w)(\s|$)|>\s*\/dev\/(sd|nvme|mmcblk|disk|hd|vd)/],
  ['delete', 'deletes files', /(^|[\s;&|(])rm\s+(-\S*[rRf]|--recursive|--force)|(^|[\s;&|(])rm\s+([^;&|]*\s)?(\/|~)|(^|[\s;&|(])rm\s[^;&|]*\*|(^|[\s;&|(])(shred|srm)\s|\bfind\b[^;&|]*\s(-delete|-exec\s+rm)\b|(^|[\s;&|(])rmdir\s+[^;&|]*(\/|~)/],
  ['git', 'throws away git history or changes', /\bgit\s+(reset\s+--hard|clean\s+-\S*f|checkout\s+--\s|restore\s+(--source|\.)|branch\s+-D|push\b[^;&|]*\s(-f|--force|--force-with-lease|--delete)\b|stash\s+(drop|clear)|filter-branch|reflog\s+expire)/],
  // (adb reboot and fastboot reboot restart the phone, which is routine: not these.)
  ['system', 'changes how the system runs', /\b(systemctl\s+(--user\s+)?(stop|disable|mask|kill|isolate|poweroff|reboot|halt)|service\s+\S+\s+stop)\b|(^|[\s;&|('"])(?<!(adb|fastboot)\s+)(shutdown|reboot|poweroff|halt|init\s+[06]|telinit)\b/],
  ['system', 'stops programs', /(^|[\s;&|(])(kill|pkill|killall|xkill)\s/],
  ['system', 'installs or removes software', /\b(apt(-get)?|aptitude|dpkg|dnf|yum|zypper|pacman|snap|flatpak|brew|port)\s+(-\S+\s+)*(install|remove|purge|autoremove|upgrade|dist-upgrade|full-upgrade|reinstall|uninstall|-S\w*|-R\w*|-i|-r|-P)\b|\bnpm\s+(i|install|uninstall|rm)\s[^;&|]*(-g|--global)\b|\bpip3?\s+uninstall\b|\bpip3?\s+install\b[^;&|]*--break-system-packages/],
  ['system', 'changes the boot, network or kernel settings', /\b(grub-install|update-grub|efibootmgr|bootctl|modprobe|insmod|rmmod|sysctl\s+-w|iptables|ip6tables|nft|ufw|firewall-cmd|crontab\s+-r|setcap|chattr|visudo|passwd|usermod|userdel|groupdel|chsh)\b/],
  ['system', 'changes owners or permissions in bulk', /\b(chmod|chown|chgrp)\s+(-\S*R|--recursive)\b|\b(chown|chgrp)\s/],
  ['system', 'runs a script straight from the internet', /\b(curl|wget)\b[^;&]*\|\s*(sudo\s+)?(ba|z|da)?sh\b|\b(ba)?sh\s+<\(\s*(curl|wget)/],
  ['outside', 'writes system files', /(>>?\s*|\btee\s+(-a\s+)?|\b(cp|mv|install|ln|rsync)\s[^;&|]*\s)\/(etc|boot|usr|bin|sbin|lib|lib64|opt|sys|proc|var|srv|root)\//]
];

// A shell command: null when it can just run, else { kind, why }.
export function commandRisk(command) {
  const c = String(command || '').replace(/\\\n/g, ' ');
  for (const [kind, why, re] of RULES) if (re.test(c)) return { kind, why };
  return null;
}

// A file the agent writes or edits: outside the home folder (or in its keys and
// start-up files) waits for a yes. Inside the home folder it just goes ahead.
const KEYS = ['.ssh', '.gnupg', '.bashrc', '.zshrc', '.profile', '.bash_profile', '.config/systemd', '.config/autostart'];
// The temporary folders are scratch space, so they go ahead too.
const under = (f, d) => f === d || f.startsWith(d + sep);
export function fileRisk(file, home = homedir(), temps = [tmpdir(), '/tmp', '/var/tmp']) {
  const f = resolve(String(file || ''));
  const h = resolve(home);
  if (temps.some((t) => under(f, resolve(t)))) return null;
  if (!under(f, h)) return { kind: 'outside', why: 'writes a file outside your home folder' };
  const rel = f.slice(h.length + 1);
  if (KEYS.some((k) => rel === k || rel.startsWith(k + '/'))) return { kind: 'keys', why: 'changes your keys or start-up files' };
  return null;
}

// The words a "yes, and don't ask again" choice shows, per kind.
export const KIND_WORDS = {
  admin: 'administrator (sudo) commands', flash: 'firmware writes', disk: 'disk writes', delete: 'deleting files',
  git: 'git history changes', system: 'system changes', outside: 'files outside your home folder', keys: 'key and start-up files',
  switchboard: 'Switchboard deletes'
};
