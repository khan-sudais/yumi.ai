#!/usr/bin/env node
// YUMI AI licence admin tool (temporary, until the admin panel exists).
// Run on the server:  node --env-file=.env admin.mjs <command> [options]
import * as A from "./src/admin-lib.mjs";
import { createPool, dbConfigFromEnv } from "./src/db.mjs";

const HELP = `YUMI AI licence admin

  create --email E [--name N] [--plan P] [--devices 1] [--days 30 | --until YYYY-MM-DD | --no-end]
         [--grace-hours 72] [--check-minutes 60] [--note T]     new licence (prints the key ONCE)
  list [--email E] [--status active|suspended|blocked]          list licences
  show <ref>                                                     licence + customer + devices
  suspend <ref> [--reason CODE] [--message TEXT]                 stop YUMI (temporary, e.g. payment)
  block <ref> [--reason CODE] [--message TEXT]                   stop YUMI (permanent, e.g. abuse)
  allow <ref>                                                    turn YUMI back on (clears reason)
  extend <ref> --days N                                          add N days to the paid-until date
  until <ref> YYYY-MM-DD | none                                  set paid-until date (none = no end)
  devices <ref> N                                                devices allowed
  grace <ref> HOURS                                              offline hours allowed
  check <ref> MINUTES                                            check-in interval
  plan <ref> NAME                                                plan name (display only)
  features <ref> channels=off [skills=on …]                      plan switches: chat | channels | automations | skills
  device-remove <dev_id> [--reason CODE] [--message TEXT]        remove one computer
  device-restore <dev_id>                                        undo removal / copy flag
  reasons                                                        reason codes for --reason
  setting <name> <value>                                         support_contact | locked_check_minutes | warn_days | copy_flag_limit | offline_until_paid (1/0)
  update <version> [--min V] [--notes-en T] [--notes-zh T]       offer a YUMI AI update (version must be on npm)
  update off                                                     stop offering updates
  audit [<ref>]                                                  change history

  <ref> = lic_… id, customer email, or licence key.`;

function parse(argv) {
  const pos = [];
  const opt = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const k = a.slice(2).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      if (k === "noEnd") opt.noEnd = true;
      else {
        if (i + 1 >= argv.length) throw new A.AdminError(`missing value for ${a}`);
        opt[k] = argv[++i];
      }
    } else pos.push(a);
  }
  return { pos, opt };
}

const fmt = (d) => (d ? new Date(d).toISOString().replace(".000Z", "Z") : "no end");

function printLicence(l) {
  console.log(
    `${l.public_id}  ${l.status}${l.reason_code ? ` (${l.reason_code})` : ""}  plan=${l.plan_name}  devices=${l.devices_allowed}` +
      `  paid_until=${fmt(l.paid_until)}  offline_grace=${l.offline_grace_hours}h  check=${l.check_every_minutes}min` +
      `${l.features ? `  features=${JSON.stringify(l.features)}` : ""}` +
      `${l.message ? `\n  message: ${l.message}` : ""}`,
  );
}

export async function main(argv, pool, actor = `admin-cli:${process.env.USER || "admin"}`) {
  const [cmd, ...rest] = argv;
  const { pos, opt } = parse(rest);
  switch (cmd) {
    case "create": {
      const r = await A.createLicence(pool, actor, opt);
      console.log(`licence ${r.public_id}  paid_until=${fmt(r.paid_until)}`);
      console.log(`KEY (shown once, give it to the customer): ${r.key}`);
      return r;
    }
    case "list": {
      const rows = await A.listLicences(pool, opt);
      for (const r of rows) {
        console.log(
          `${r.public_id}  ${r.email}  ${r.status}${r.reason_code ? `(${r.reason_code})` : ""}  ${r.plan_name}  devices ${r.devices_active}/${r.devices_allowed}  until ${fmt(r.paid_until)}`,
        );
      }
      return rows;
    }
    case "show": {
      const r = await A.showLicence(pool, pos[0]);
      console.log(`customer: ${r.customer.email}${r.customer.name ? ` (${r.customer.name})` : ""}`);
      printLicence(r.licence);
      for (const d of r.devices) {
        console.log(
          `  ${d.public_id}  ${d.status}${d.reason_code ? `(${d.reason_code})` : ""}  ${d.name || "?"}  ${d.os || ""}  v${d.app_version || "?"}  last_seen ${fmt(d.last_seen)}${d.copy_flags ? `  copy_flags=${d.copy_flags}` : ""}`,
        );
      }
      return r;
    }
    case "suspend":
    case "block":
    case "allow": {
      const status = cmd === "allow" ? "active" : cmd === "block" ? "blocked" : "suspended";
      const l = await A.setStatus(pool, actor, pos[0], status, opt.reason, opt.message);
      printLicence(l);
      return l;
    }
    case "extend": {
      const l = await A.extend(pool, actor, pos[0], opt.days);
      printLicence(l);
      return l;
    }
    case "until": {
      const l = await A.setUntil(pool, actor, pos[0], pos[1] === "none" ? null : pos[1]);
      printLicence(l);
      return l;
    }
    case "devices":
    case "grace":
    case "check":
    case "plan": {
      const field = { devices: "devices_allowed", grace: "offline_grace_hours", check: "check_every_minutes", plan: "plan_name" }[cmd];
      const l = await A.setLicenceField(pool, actor, pos[0], field, pos[1]);
      printLicence(l);
      return l;
    }
    case "features": {
      const changes = {};
      for (const p of pos.slice(1)) {
        const m = /^(\w+)=(on|off)$/.exec(p);
        if (!m) throw new A.AdminError("use name=on|off");
        changes[m[1]] = m[2] === "on";
      }
      const l = await A.setFeatures(pool, actor, pos[0], changes);
      printLicence(l);
      return l;
    }
    case "device-remove":
      await A.removeDevice(pool, actor, pos[0], opt.reason, opt.message);
      console.log(`removed ${pos[0]}`);
      return;
    case "device-restore":
      await A.restoreDevice(pool, actor, pos[0]);
      console.log(`restored ${pos[0]}`);
      return;
    case "reasons": {
      const [rows] = await pool.query("SELECT code, title, message FROM reasons ORDER BY sort_order");
      for (const r of rows) console.log(`${r.code.padEnd(20)} ${r.title} — ${r.message}`);
      return rows;
    }
    case "update":
      if (pos[0] === "off") await A.setUpdate(pool, actor, {});
      else await A.setUpdate(pool, actor, { latest: pos[0] ?? "", min: opt.min ?? "", notesEn: opt.notesEn ?? "", notesZh: opt.notesZh ?? "" });
      console.log(pos[0] === "off" ? "update offers turned off" : `offering YUMI AI ${pos[0]}${opt.min ? ` (minimum ${opt.min})` : ""}`);
      break;
    case "setting":
      await A.setSetting(pool, actor, pos[0], pos.slice(1).join(" "));
      console.log(`setting ${pos[0]} updated`);
      return;
    case "audit": {
      const rows = await A.auditFor(pool, pos[0]);
      for (const r of rows) console.log(`${fmt(r.at)}  ${r.actor}  ${r.action}  ${r.detail ? JSON.stringify(r.detail) : ""}`);
      return rows;
    }
    default:
      console.log(HELP);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const pool = createPool(dbConfigFromEnv());
  try {
    await main(process.argv.slice(2), pool);
  } catch (e) {
    console.error(e instanceof A.AdminError ? `error: ${e.message}` : e);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
