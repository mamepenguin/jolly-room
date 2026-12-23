#!/bin/sh
# The photos of the sample diary, taken in the sample room while its owner is out. Copy a line, change the date, the place
# to stand and the point to look at, and you have photos of your own.
#   sh scripts/sample_photos.sh http://127.0.0.1:8795 app/packs/memories/sample-diary/photos
P='480x360@1|3000|bare(); go("outing");'
shot() { echo "$1.jpg|instance=${INSTANCE:-jolly}&date=$2&at=$3&weather=$4|$P from($5, $6, $7)"; }
node "$(dirname "$0")/snap.mjs" "$2" "$1" \
  "$(shot mochi    2026-01-02 08:00 sunny '[0.98,0.86,-1.80]' '[0.73,0.60,-2.43]' 30)" \
  "$(shot snow     2026-02-08 13:00 snow '[-4.6,2.4,4.9]'  '[0.0,0.75,0.0]'   42)" \
  "$(shot cherry   2026-04-05 10:00 sunny  '[-0.1,1.25,0.95]'  '[-1.55,0.95,-1.2]' 46)" \
  "$(shot daisies  2026-05-17 15:30 sunny '[1.5,0.55,4.7]'   '[-0.5,-0.15,2.7]' 44)" \
  "$(shot rain     2026-06-20 14:00 rain   '[0.7,1.5,2.75]'    '[2.0,1.0,1.1]'     44)" \
  "$(shot stars    2026-07-07 21:30 sunny  '[-0.55,1.15,1.35]' '[-2.0,1.15,2.65]'  44)" \
  "$(shot chime    2026-08-02 11:30 sunny  '[1.35,1.75,-0.55]' '[2.35,1.95,0.25]'  40)" \
  "$(shot lemon    2026-08-23 16:00 sunny '[-3.5,1.45,0.75]' '[-1.4,0.9,-1.15]' 42)" \
  "$(shot guitar   2026-09-20 17:30 sunny  '[0.35,1.05,0.75]'  '[1.75,0.55,-0.6]'  42)" \
  "$(shot pumpkins 2026-10-31 18:30 cloudy '[-2.75,0.62,-1.5]' '[-1.35,0.16,-0.4]' 38)" \
  "$(shot maple    2026-11-14 15:30 sunny '[-3.3,0.75,-0.2]' '[-1.5,1.0,-1.25]' 48)" \
  "$(shot tree     2026-12-06 19:00 snow   '[-0.2,1.3,1.35]'   '[-1.55,1.05,-1.1]' 46)"
