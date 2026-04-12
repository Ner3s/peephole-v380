import * as crypto from "crypto";
import * as t from "typebase";

export const loginStruct = t.Struct.define([
  ["command", t.i32],
  ["unknown1", t.ui32],
  ["unknown2", t.ui8],
  ["unknown3", t.ui32],
  ["deviceId", t.ui32],
  ["hostDateTime", t.List.define(t.ui8, 32)],
  ["username", t.List.define(t.ui8, 32)],
  ["password", t.List.define(t.ui8, 32)],
]);

export const streamLoginLanStruct = t.Struct.define([
  ["command", t.i32],
  ["deviceId", t.ui32],
  ["unknown1", t.ui32],
  ["maybeFps", t.ui16],
  ["authTicket", t.ui32],
  ["unknown3", t.ui32],
  ["unknown4", t.ui32],
  ["resolution", t.ui32],
  ["unknown6", t.ui32],
]);

export const streamStartStruct = t.Struct.define([
  ["command", t.i32],
  ["unknown1", t.ui32],
]);

export const loginRespStruct = t.Struct.define([
  ["command", t.i32],
  ["loginResult", t.i32],
  ["resultValue", t.i32],
  ["version", t.ui8],
  ["authTicket", t.ui32],
  ["session", t.ui32],
  ["deviceType", t.ui8],
  ["camType", t.ui8],
  ["vendorId", t.ui16],
  ["isDomainExists", t.ui16],
  ["domain", t.List.define(t.ui8, 32)],
  ["recDevId", t.i32],
  ["nChannels", t.ui8],
  ["nAudioPri", t.ui8],
  ["nVideoPri", t.ui8],
  ["nSpeaker", t.ui8],
  ["nPtzPri", t.ui8],
  ["nReversePri", t.ui8],
  ["nPtzXPri", t.ui8],
  ["nPtzXCount", t.ui8],
  ["settings", t.List.define(t.ui8, 32)],
  ["panoX", t.ui16],
  ["panoY", t.ui16],
  ["panoRad", t.ui16],
  ["unknown1", t.ui32],
  ["canUpdateDevice", t.ui32],
]);

export const streamLogin301RespStruct = t.Struct.define([
  ["command", t.i32],
  ["v21", t.i32],
  ["maybeFps", t.ui16],
  ["width", t.ui32],
  ["height", t.ui32],
]);

export const streamStruct = t.Struct.define([
  ["type", t.ui8],
  ["index", t.ui8],
  ["totalFrame", t.ui16],
  ["curFrame", t.ui16],
  ["len", t.ui16],
]);

export function generatePassword(password: string): Buffer {
  const randomChars =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz1234567890!@#$%^&*()_+-=";

  const generateRandomPrintable = (length: number): string => {
    let text = "";

    for (let i = 0; i < length; i++) {
      text += randomChars[Math.floor(Math.random() * randomChars.length)];
    }

    return text;
  };

  const blockLen = 16;
  const randomKey = generateRandomPrintable(blockLen);
  const staticKey = "macrovideo+*#!^@";
  const pad = Buffer.alloc(blockLen - (password.length % blockLen), 0);

  const cipher1 = crypto.createCipheriv("aes-128-ecb", staticKey, null);
  const cipher2 = crypto.createCipheriv("aes-128-ecb", randomKey, null);

  cipher1.setAutoPadding(true);
  const catBuff = Buffer.concat([Buffer.from(password), pad]);

  const res1 = cipher1.update(catBuff);
  const res2 = cipher2.update(res1);

  return Buffer.concat([Buffer.from(randomKey), res2]);
}
