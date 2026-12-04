#!/bin/sh
cd /home/user/work/builder
S="v10f v10g v10h v10j v10k v10l studio canvas pro datalogic v06b cms v07 v07b v08 v08b v09a-smoke v09a board v09b v09b3 v09b4 v09b5 v09b6 v10a v10b v10b2 v10c v10e-studio meridian v10m v10o v10p v11a v11b v11c v11d v11e v11fs v11g v11h v11h2 v11j v11j2 v11k v11k2"
for s in $S unit; do rm -f /tmp/done-$s; done
rm -f /tmp/regress-done
run() { for s in "$@"; do sh /tmp/run-suite.sh $s; done; }
run studio canvas pro datalogic v06b cms &
run v07 v07b v08 v08b v09a-smoke v09a v10o v11b v11c v11d v11e v11fs v11g v11h v11h2 &
run board v09b v09b3 v09b4 v09b5 v09b6 v10k v10l v10p &
run v10a v10b v10b2 v10c meridian v10f v10g v10h v10j v10m v11a &
run v11j v11j2 v11k v11k2 v11k3 v11k3s v11l v11m v11n v11o v11p v11q v11r v11s v11t v11u v11v v11w v12a v12b v12c v12d v12e v12g v12h v12i v12j v12k v12l v12n v12o v13a v13b v13c v13d v20d polish-a anim-flow agent flows cmsapi openrouter maps vision agent2 phone-ui wdb htmldb mcpauth libs nav coop native-code ios-polish access &
wait
run v10e-studio
node --test tests/*.test.ts > /tmp/unit.log 2>&1; echo $? > /tmp/done-unit
touch /tmp/regress-done
