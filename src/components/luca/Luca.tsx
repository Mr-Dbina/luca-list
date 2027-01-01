import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useImperativeHandle, useRef, useState, type ReactNode, type Ref } from 'react';
import {
  Animated,
  AppState,
  Easing,
  Image,
  Pressable,
  StyleSheet,
  useAnimatedValue,
  View,
  type ViewStyle,
} from 'react-native';

import {
  LUCA_CANVAS,
  LUCA_PEEK_EDGE_Y,
  lucaHeadPivots,
  lucaLayers,
  lucaPoses,
  type LucaLayer,
  type LucaPoint,
  type LucaPose,
  type LucaPoseRig,
} from './lucaRig';
import { useReduceMotion } from './useReduceMotion';

export interface LucaHandle {
  blink: () => void;
  wag: (times?: number) => void;
  ears: () => void;
  nod: (degrees?: number) => void;
  bounce: (times?: number) => void;
  shakePaw: () => void;
  rubEye: () => void;
}

export interface LucaProps {
  pose: LucaPose;
  // Width and height. The lying and side poses are drawn smaller: pass about 20% more when one replaces a sitting pose.
  size: number;
  // false = a still picture.
  animated?: boolean;
  // Default: he reacts to the tap.
  onPress?: () => void;
  // Without a label he is decoration, hidden from screen readers.
  accessibilityLabel?: string;
  testID?: string;
  // LucaPeekCard draws the paws itself, over the card.
  withoutPaw?: boolean;
  ref?: Ref<LucaHandle>;
}

const EASE = Easing.inOut(Easing.ease);
const IDLE_MIN_MS = 2200;
const IDLE_RANGE_MS = 2200;
const REDUCED_FADE_MS = 120;
const GROUND = '94%';

const degrees = (value: Animated.Value) =>
  value.interpolate({ inputRange: [-90, 90], outputRange: ['-90deg', '90deg'] });

const keyframes = (value: Animated.Value, inputRange: number[], outputRange: number[] | string[]) =>
  value.interpolate({ inputRange, outputRange: outputRange as string[] });

const tween = (value: Animated.Value, toValue: number, duration: number, easing = EASE) =>
  Animated.timing(value, { toValue, duration, easing, useNativeDriver: true });

// Plays a 0 to 1 motion from its start. Every motion is at rest at 1.
function play(value: Animated.Value, duration: number, times = 1) {
  value.stopAnimation();
  value.setValue(0);
  const once = tween(value, 1, duration);
  (times > 1 ? Animated.loop(once, { iterations: times }) : once).start();
}

function layersOf(rig: LucaPoseRig, withoutPaw: boolean): LucaLayer[] {
  const optional = [rig.shadow && 'shadow', rig.tail, rig.prop, withoutPaw ? undefined : rig.paw];
  return [
    rig.body,
    ...optional.filter((name): name is LucaLayer => Boolean(name)),
    'head-ruff',
    'earL',
    'earR',
    'head-head',
    `eyes-${rig.eyes ?? 'open'}`,
    'eyes-closed',
    `mouth-${rig.mouth ?? 'open'}`,
  ];
}

// One drawn pose. It stays invisible until every layer has loaded, then fades in.
function PoseView({
  pose,
  size,
  leaving,
  active,
  reduced,
  withoutPaw,
  onReady,
  onGone,
  ref,
}: {
  pose: LucaPose;
  size: number;
  leaving: boolean;
  active: boolean;
  reduced: boolean;
  withoutPaw: boolean;
  onReady: () => void;
  onGone: () => void;
  ref?: Ref<LucaHandle>;
}) {
  const rig: LucaPoseRig = lucaPoses[pose];
  const u = size / LUCA_CANVAS;
  const enter = useAnimatedValue(0);
  const leave = useAnimatedValue(0);
  const breath = useAnimatedValue(0);
  const lid = useAnimatedValue(0);
  const head = useAnimatedValue(0);
  const tail = useAnimatedValue(1);
  const ear = useAnimatedValue(1);
  const hop = useAnimatedValue(1);
  const shake = useAnimatedValue(1);
  const rub = useAnimatedValue(1);
  const [ready, setReady] = useState(false);
  const pendingLayers = useRef(layersOf(rig, withoutPaw).length);
  // Motions asked for before the picture is visible start together with it.
  const queued = useRef<(() => void)[]>([]);

  const canBlink = rig.eyes === undefined || rig.eyes === 'open' || rig.eyes === 'up';

  useImperativeHandle(ref, () => {
    const move = (motion: () => void) => {
      if (!active) return;
      if (ready) motion();
      else queued.current.push(motion);
    };
    const wag = (times = 4) => move(() => play(tail, 210, times));
    const ears = () => move(() => play(ear, 380));
    return {
      wag,
      ears,
      blink: () =>
        move(() => {
          if (canBlink) Animated.sequence([tween(lid, 1, 1), Animated.delay(130), tween(lid, 0, 1)]).start();
        }),
      nod: (angle = 7) =>
        move(() => Animated.sequence([tween(head, angle, 315), Animated.delay(315), tween(head, 0, 270)]).start()),
      bounce: (times = 2) => {
        move(() => play(hop, 400, times));
        ears();
        wag(times * 2);
      },
      shakePaw: () => move(() => play(shake, 620)),
      rubEye: () =>
        move(() => {
          play(rub, 420, 4);
          Animated.loop(Animated.sequence([tween(head, -2.5, 210), tween(head, 0, 210)]), { iterations: 4 }).start();
        }),
    };
  }, [active, ready, canBlink, tail, ear, lid, head, hop, shake, rub]);

  useEffect(() => {
    if (!ready) return;
    tween(enter, 1, reduced ? REDUCED_FADE_MS : 250, Easing.out(Easing.ease)).start();
    queued.current.splice(0).forEach((motion) => motion());
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a later change of the setting must not replay the fade
  }, [ready, enter]);

  useEffect(() => {
    if (!leaving) return;
    const fade = tween(leave, 1, reduced ? REDUCED_FADE_MS : 140);
    fade.start(({ finished }) => {
      if (finished) onGone();
    });
    return () => fade.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one fade per departure
  }, [leaving, leave]);

  const breathing = active && pose === 'sleep';
  useEffect(() => {
    if (!breathing) return;
    const loop = Animated.loop(Animated.sequence([tween(breath, 1, 1700), tween(breath, 0, 1700)]));
    loop.start();
    return () => {
      loop.stop();
      breath.setValue(0);
    };
  }, [breathing, breath]);

  useEffect(
    () => () => [enter, leave, breath, lid, head, tail, ear, hop, shake, rub].forEach((value) => value.stopAnimation()),
    [enter, leave, breath, lid, head, tail, ear, hop, shake, rub],
  );

  const fill: ViewStyle = { position: 'absolute', left: 0, top: 0, width: size, height: size };
  const at = ([x, y]: LucaPoint): [number, number, number] => [x * u, y * u, 0];
  const layerLoaded = () => {
    pendingLayers.current -= 1;
    if (pendingLayers.current !== 0) return;
    setReady(true);
    onReady();
  };
  const picture = (name: LucaLayer) => (
    <Image
      source={lucaLayers[name]}
      onLoadEnd={layerLoaded}
      fadeDuration={0}
      resizeMethod="resize"
      accessibilityIgnoresInvertColors
      style={{ width: size, height: size }}
    />
  );
  const turning = (
    name: LucaLayer,
    pivot: LucaPoint,
    transform: Animated.WithAnimatedValue<ViewStyle>['transform'],
  ) => (
    <Animated.View key={name} style={[fill, { transformOrigin: at(pivot), transform }]}>
      {picture(name)}
    </Animated.View>
  );
  const still = (name: LucaLayer) => (
    <View key={name} style={fill}>
      {picture(name)}
    </View>
  );

  const [restL, restR] = rig.ears ?? [0, 0];
  const earTurn = (rest: number, side: 1 | -1) => [
    {
      rotate: keyframes(
        ear,
        [0, 1 / 3, 2 / 3, 1],
        [0, 9, -2, 0].map((turn) => `${rest + turn * side}deg`),
      ),
    },
  ];
  const tailLayer = rig.tail
    ? turning(rig.tail, rig.tailPivot ?? [0, 0], [
        { rotate: keyframes(tail, [0, 0.25, 0.75, 1], ['0deg', '-10deg', '7deg', '0deg']) },
      ])
    : null;
  const pawLayer =
    rig.paw && !withoutPaw
      ? turning(rig.paw, rig.pawPivot ?? [0, 0], [
          { translateX: keyframes(rub, [0, 0.5, 1], [0, -0.015 * size, 0]) },
          { translateY: keyframes(rub, [0, 0.5, 1], [0, 0.025 * size, 0]) },
          { rotate: keyframes(shake, [0, 0.25, 0.5, 0.75, 1], ['0deg', '12deg', '-6deg', '8deg', '0deg']) },
          { rotate: keyframes(rub, [0, 0.5, 1], ['0deg', '-3deg', '0deg']) },
        ])
      : null;
  const [x, y, turn, scale] = rig.head;
  const origin = lucaHeadPivots.origin;

  return (
    <Animated.View
      pointerEvents="none"
      // Fades the dog as one picture; without this Android fades each layer and they show through each other.
      needsOffscreenAlphaCompositing
      style={[
        styles.pose,
        {
          width: size,
          height: size,
          marginLeft: -size / 2,
          transformOrigin: ['50%', GROUND, 0],
          opacity: leaving
            ? keyframes(leave, [0, 1], [1, 0])
            : reduced
              ? enter
              : keyframes(enter, [0, 0.6, 1], [0, 1, 1]),
          transform: [
            { translateY: keyframes(hop, [0, 0.45, 0.9, 1], [0, -0.09 * size, 0, 0]) },
            { scaleX: keyframes(hop, [0, 0.45, 0.9, 1], [1.03, 0.985, 1.03, 1]) },
            { scaleY: keyframes(hop, [0, 0.45, 0.9, 1], [0.95, 1.03, 0.95, 1]) },
            { scaleX: reduced ? 1 : keyframes(enter, [0, 0.6, 1], [0.97, 1.01, 1]) },
            { scaleY: reduced ? 1 : keyframes(enter, [0, 0.6, 1], [0.94, 1.02, 1]) },
          ],
        },
      ]}
    >
      {rig.shadow ? (
        <Image
          source={lucaLayers.shadow}
          onLoadEnd={layerLoaded}
          fadeDuration={0}
          resizeMode="stretch"
          accessibilityIgnoresInvertColors
          style={{
            position: 'absolute',
            left: (rig.shadow[0] - rig.shadow[1]) * u,
            top: 928 * u,
            width: 2 * rig.shadow[1] * u,
            height: 60 * u,
          }}
        />
      ) : null}
      <Animated.View
        style={[
          fill,
          {
            transformOrigin: ['50%', GROUND, 0],
            transform: [
              { scaleX: keyframes(breath, [0, 1], [1, 1.012]) },
              { scaleY: keyframes(breath, [0, 1], [1, 1.022]) },
            ],
          },
        ]}
      >
        {rig.tailInFront ? null : tailLayer}
        {still(rig.body)}
        {rig.tailInFront ? tailLayer : null}
        {rig.prop ? still(rig.prop) : null}
        {rig.pawInFront ? null : pawLayer}
        <View
          style={[
            fill,
            {
              transformOrigin: at(origin),
              transform: [
                { translateX: (x - origin[0]) * u },
                { translateY: (y - origin[1]) * u },
                { rotate: `${turn}deg` },
                { scale },
              ],
            },
          ]}
        >
          <Animated.View
            style={[fill, { transformOrigin: at(lucaHeadPivots.neck), transform: [{ rotate: degrees(head) }] }]}
          >
            {still('head-ruff')}
            {turning('earL', lucaHeadPivots.earL, earTurn(restL, 1))}
            {turning('earR', lucaHeadPivots.earR, earTurn(restR, -1))}
            {still('head-head')}
            <Animated.View style={[fill, { opacity: keyframes(lid, [0, 1], [1, 0]) }]}>
              {picture(`eyes-${rig.eyes ?? 'open'}`)}
            </Animated.View>
            <Animated.View style={[fill, { opacity: lid }]}>{picture('eyes-closed')}</Animated.View>
            {still(`mouth-${rig.mouth ?? 'open'}`)}
          </Animated.View>
        </View>
        {rig.pawInFront ? pawLayer : null}
      </Animated.View>
    </Animated.View>
  );
}

// True while the screen is focused and the app is in front.
function useOnStage(): boolean {
  const [focused, setFocused] = useState(true);
  const [front, setFront] = useState(AppState.currentState !== 'background');
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => setFront(next === 'active'));
    return () => subscription.remove();
  }, []);
  return focused && front;
}

interface Shown {
  key: number;
  pose: LucaPose;
  size: number;
  ready: boolean;
}

// CMP-28. Luca, the mascot. Changing `pose` crossfades to it once its picture has loaded.
export function Luca({
  pose,
  size,
  animated = true,
  onPress,
  accessibilityLabel,
  testID,
  withoutPaw = false,
  ref,
}: LucaProps) {
  const reduced = useReduceMotion();
  const onStage = useOnStage();
  const active = animated && reduced === false && onStage;
  const dog = useRef<LucaHandle>(null);
  const taps = useRef(0);
  const [shown, setShown] = useState<Shown[]>([{ key: 0, pose, size, ready: false }]);

  const latest = shown[shown.length - 1];
  if (latest.pose !== pose) {
    // The old picture keeps its own size while it fades out.
    setShown([...shown.filter((item) => item.ready), { key: latest.key + 1, pose, size, ready: false }]);
  } else if (latest.size !== size) {
    setShown([...shown.slice(0, -1), { ...latest, size }]);
  }

  useImperativeHandle(
    ref,
    () => ({
      blink: () => dog.current?.blink(),
      wag: (times) => dog.current?.wag(times),
      ears: () => dog.current?.ears(),
      nod: (angle) => dog.current?.nod(angle),
      bounce: (times) => dog.current?.bounce(times),
      shakePaw: () => dog.current?.shakePaw(),
      rubEye: () => dog.current?.rubEye(),
    }),
    [],
  );

  const idling = active && pose !== 'sleep';
  useEffect(() => {
    if (!idling) return;
    let timer: ReturnType<typeof setTimeout>;
    const next = () => {
      timer = setTimeout(
        () => {
          dog.current?.blink();
          const roll = Math.random();
          if (roll < 0.4) dog.current?.wag(3);
          else if (roll < 0.6) dog.current?.ears();
          next();
        },
        IDLE_MIN_MS + Math.random() * IDLE_RANGE_MS,
      );
    };
    next();
    return () => clearTimeout(timer);
  }, [idling]);

  const react = () => {
    const turn = taps.current % 3;
    taps.current += 1;
    if (turn === 0) dog.current?.bounce(1);
    else if (turn === 1) dog.current?.nod(9);
    else dog.current?.ears();
    if (turn > 0) dog.current?.wag(5);
    dog.current?.blink();
  };

  const labelled = Boolean(accessibilityLabel);
  return (
    <Pressable
      testID={testID}
      accessible={labelled}
      accessibilityRole={labelled ? (onPress ? 'button' : 'image') : undefined}
      accessibilityLabel={accessibilityLabel}
      accessibilityElementsHidden={!labelled}
      importantForAccessibility={labelled ? 'yes' : 'no-hide-descendants'}
      onPress={onPress ?? react}
      style={{ width: size, height: size }}
    >
      {shown.map((item, index) => {
        const top = index === shown.length - 1;
        return (
          <PoseView
            key={item.key}
            ref={top ? dog : undefined}
            pose={item.pose}
            size={item.size}
            leaving={!top && latest.ready}
            active={active}
            reduced={reduced !== false}
            withoutPaw={withoutPaw}
            onReady={() =>
              setShown((all) => all.map((other) => (other.key === item.key ? { ...other, ready: true } : other)))
            }
            onGone={() => setShown((all) => all.filter((other) => other.key !== item.key))}
          />
        );
      })}
    </Pressable>
  );
}

// The artwork above this line is empty in `peek`.
const PEEK_TOP_Y = 250;
// Nothing of him shows this far below the card's edge.
const PEEK_BOTTOM_Y = 850;

// CMP-29. Luca looks over the top edge of any card, with his paws on it.
export function LucaPeekCard({ size, children, ref }: { size: number; children: ReactNode; ref?: Ref<LucaHandle> }) {
  const reduced = useReduceMotion();
  const rise = useAnimatedValue(0);
  const u = size / LUCA_CANVAS;
  const box: ViewStyle = {
    position: 'absolute',
    top: -PEEK_TOP_Y * u,
    left: '50%',
    marginLeft: -size / 2,
    width: size,
    height: size,
  };

  useEffect(() => {
    if (reduced === null) return;
    const animation = tween(rise, 1, reduced ? 0 : 460, Easing.out(Easing.ease));
    animation.start();
    return () => animation.stop();
  }, [reduced, rise]);

  return (
    <View style={{ paddingTop: Math.max(0, LUCA_PEEK_EDGE_Y - PEEK_TOP_Y) * u }}>
      {size > 0 ? (
        <View pointerEvents="box-none" style={[styles.peekClip, { height: (PEEK_BOTTOM_Y - PEEK_TOP_Y) * u }]}>
          <Animated.View
            style={[
              box,
              { transform: [{ translateY: keyframes(rise, [0, 0.75, 1], [0.62 * size, -0.03 * size, 0]) }] },
            ]}
          >
            <Luca ref={ref} pose="peek" size={size} withoutPaw />
          </Animated.View>
        </View>
      ) : null}
      {children}
      {size > 0 ? (
        <Animated.View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[box, { opacity: keyframes(rise, [0, 0.65, 1], [0, 0, 1]) }]}
        >
          <Image
            source={lucaLayers['peek-paw']}
            fadeDuration={0}
            resizeMethod="resize"
            accessibilityIgnoresInvertColors
            style={{ width: size, height: size }}
          />
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  pose: { position: 'absolute', left: '50%', bottom: 0 },
  peekClip: { position: 'absolute', top: 0, left: 0, right: 0, overflow: 'hidden' },
});
