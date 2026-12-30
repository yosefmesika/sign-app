# The Huidu C10 protocol

This document describes the network protocol used by HDPlayer to talk to a
Huidu C10 LED controller, based on Wireshark captures against firmware
5.3.31.0 (FPGA 6.23.2.0, 192x96). The client in `server/sign/` implements
this protocol and has been tested against `server/sign/simulator.js` and the
captured traffic; it has not yet been tested against a physical controller.

## Addresses and ports

Over a direct Ethernet cable with no DHCP server, the C10 assigns itself
`169.254.255.254` and expects the PC on a `169.254.x.x` link-local address.

| | Controller | PC |
|---|---|---|
| TCP | listens on 9527 | ephemeral port |
| UDP | 9527 | 9526 |

## UDP

Every packet starts with 4 header bytes and a u16 LE command. Controller IDs
follow as ASCII padded with NUL bytes to 15 bytes (for example
`C10-00-00001`).

Search. HDPlayer broadcasts from port 9526 to `255.255.255.255:9527` every
two seconds:

```
00000001 0100
```

The controller answers to the sender's address and port:

```
00000001 0200 "C10-00-00001" 000000
```

Status push. The controller sends header `04000001`, command `0x0340`, the ID,
4 sequence bytes, and UTF-8 XML:

```
04000001 4003 "C10-00-00001" 000000 50010000
<?xml version="1.0" encoding="utf-8"?>
<ext1>
    <PlayStatus value="1"/>
    <ProgramIndex index="0"/>
</ext1>
```

The PC answers with command `0x0341`, the same 15-byte ID and the same 4
sequence bytes (25 bytes total).

## TCP framing

Every TCP message in both directions is:

```
u16 LE  total length (these 4 header bytes included)
u16 LE  message type
...     body
```

The maximum message length is 9216 bytes, leaving 9212 bytes per file chunk.

## Connection handshake

Every TCP connection starts with:

```
PC         000b 00000001
controller 000c 03000001
```

The next message selects the session mode: `0300` for XML SDK calls, `000d`
for program upload, `0021` for hardware settings read, and `0068` for status
monitoring.

## Heartbeat

On long-lived connections, HDPlayer sends `005f` (empty body) every 6 seconds.
The controller sends `0060` (empty body) in response and occasionally on its
own. SignApp sends `005f` on SDK connections and ignores unsolicited `0060`.

## XML requests ("SDK")

```
PC         0300
controller 0301 00000000
```

Each XML request goes in three acknowledged steps:

| Step | PC sends | Controller answers |
|---|---|---|
| start | `0200 00000000` | `0201 0000` |
| XML | `0202 0000` + XML | `0203 0000` |
| end | `0204 0000` | `0205 0000` |

The controller replies the same way with `0200 01000000`, one or more
`0202 0100` + XML chunks, and `0204 0100`, each acknowledged by the PC with
`0000`.

Requests use LF line endings, 4-space indentation, `guid="##GUID"`, and no
trailing newline:

```xml
<?xml version="1.0" encoding="utf-8"?>
<sdk guid="##GUID">
    <in method="GetTimeInfo"/>
    <in method="GetSensorInfo"/>
</sdk>
```

Each `<in>` receives a matching `<out method="..." result="0">`. Every SDK
session begins with `GetIFVersion` (`<version value="##value"/>`) followed by
`TryLock`.

### Reading device info

The read-only check queries 18 `Get*` methods in one call: `GetDeviceName`,
`GetFirewareVersion` (controller spelling), `GetKeyDefine`, `GetPlayStatus`,
`GetBootLogo`, `GetSensorInfo`, `GetGPSInfo`, `GetCurrentLuminance`,
`GetCurrentTemperature`, `GetCurrentHumity` (controller spelling),
`GetSwitchTime`, `GetTimeInfo`, `GetLuminancePloy`, `GetScreenInfo`,
`GetLicense`, `GetEth0Info`, `GetWifiInfo`, and `GetPppoeInfo`.

### Setting the clock

Clock sync reads `GetTimeInfo`, sends `SetTimeInfo` with the PC's local time
(`YYYY-MM-DD HH:MM:SS`) while keeping the controller's `timezone` and `summer`
flag unchanged and `sync="none"`, then reads `GetTimeInfo` again to confirm.

## Sending a program

Program upload runs on its own TCP connection without SDK framing:

| PC | Controller | Notes |
|---|---|---|
| `000d` | `000e 00000000` | begin transfer |
| `000f` u64 LE | `0010 01000000` | total bytes of program + all referenced files |
| `0011` | `0012` names | existing files on controller (32-char MD5 + NUL) |
| `0011` | `0012 00` | lone `00` terminates the list |
| `0013` | `0014` 9 zero bytes | list complete |
| `0015` u32 LE x n | `0016 00000000` | 0-based indexes of unused files to delete |
| for each missing file, then the `.boo` last: | | |
| `0017` "md5.ext" NUL | `0018 00000000` | open file |
| `0019` data | `001a 00000000` | 9212-byte chunks, up to 2 in flight |
| `001b` | | end of file |
| | `001c 00000000` | file stored |
| after all files: | | |
| `001d` | `001e` (empty) | finish |
| `001f` | `0020` (empty) | apply new program |

The total in `000f` counts the `.boo` file plus every distinct media file it
references, including files already on the controller that are skipped during
upload.

## Program XML format

The program uploaded to the controller uses CRLF line endings and differs from
the `.boo` saved in HDPlayer's `work` folder:

- The root controller node carries firmware attributes (`AppVersion`
  `5.3.31.0`, `DeviceModel` `C10`, `SvnVersion` `5108`, `TimeZone`, `Width`,
  `Height`) and a `communication` list naming the controller ID.
- Each scene receives a fresh `__GUID__` on every send.
- Referenced files are rewritten to `<factory>/<md5>.<ext>` with an `MD5`
  attribute, except Photo items (`FileKey="Photo"`), which use their
  `ConvertImage` path plus `MD5`. Files that cannot be found stay unchanged
  without an `MD5` attribute.
- Empty attributes are written `<Attribute Name="Html"></Attribute>`; empty
  lists are self-closing (`<List ... />`).

Browser-rendered scenes (text and new pictures) are sent as static
`HD_Text3D_Plugin` items with `ImageCounts="90"`: one full-size PNG repeated
90 times back to back in a single `.png` file.

Schedule limits (`SpecifiedDate`, `DateLimit`, `SpecifiedWeek`, weekday flags,
`UseSpacifiled`, `SpaceStartTime`, `SpaceStopTime`, `TimeLimit`) are standard
scene attributes sent in the same form HDPlayer saves.

## Hardware settings (read-only)

`server/sign/settings.js` implements only the read sequence:

```
PC         0021
controller 0022 00000000
PC         0027 000500
controller 0028 060000000000
PC         0027 000700 <BoxHwConfig>...<Action Value="GetSetting"/></BoxHwConfig>
controller 0028 080000000000
controller 0027 000700 <BoxHwConfig>...</BoxHwConfig>
PC         0028 704a00000000
```

Hardware parameter write types (`0x003d`, `0x0041`) are listed in `FORBIDDEN`
in `server/sign/protocol.js`. `frame()` and `Link.send()` throw if asked to
build or transmit them, and no code in SignApp constructs `SetSetting` XML.

## Known gaps

- Direct upload from SignApp has not yet been run against a physical C10
  controller; testing so far is against `server/sign/simulator.js` and the
  Wireshark captures.
- `0015` (delete list) with zero entries did not appear in the HDPlayer
  capture (in practice the previous `.boo` always has a different MD5).
- Cross-midnight hour ranges work in SignApp's local preview; whether the C10
  firmware treats `from > to` the same way was not observed in the capture.
- Converting a newly uploaded animated GIF into HDPlayer's exact `Photo`
  format (fixed-size quantized GIF87a with per-frame tables) is not
  implemented; newly uploaded GIFs are sent as static first frames directly,
  or preserved as animated GIFs when exported through HDPlayer.
