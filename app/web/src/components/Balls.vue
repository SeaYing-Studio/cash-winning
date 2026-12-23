<script setup>
/**
 * 展示态号码球：与 PC 原型 showBalls() 生成的 DOM 完全一致
 * <div class="balls tight"><div class="ball show red hit|miss">…</div>…</div>
 * 实心 = 中选，半透明 = 未中，无外圈；front/back 同容器拼接以便折行。
 */
import { computed } from 'vue';
import { GAMES } from '../../../shared/engine.js';

const props = defineProps({
  gameCode: String,
  front: { type: Array, default: () => [] },
  back: { type: Array, default: () => [] },
  hitF: { type: Array, default: null },
  hitB: { type: Array, default: null },
  tight: Boolean
});

const g = computed(() => GAMES[props.gameCode] || { front: { cls: 'digit' }, back: null });
const clsF = computed(() => g.value.front.cls || 'digit');
const clsB = computed(() => (g.value.back && g.value.back.cls) || 'digit');
const stateF = i => props.hitF ? (props.hitF[i] ? 'hit' : 'miss') : 'plain';
const stateB = i => props.hitB ? (props.hitB[i] ? 'hit' : 'miss') : 'plain';
const titleF = i => props.hitF ? (props.hitF[i] ? '中选' : '未中') : '';
const titleB = i => props.hitB ? (props.hitB[i] ? '中选' : '未中') : '';
</script>

<template>
  <div class="balls" :class="{ tight }">
    <div v-for="(n, i) in front" :key="'f' + i" class="ball show" :class="[clsF, stateF(i)]" :title="titleF(i)">{{ n }}</div>
    <div v-for="(n, i) in back" :key="'b' + i" class="ball show" :class="[clsB, stateB(i)]" :title="titleB(i)">{{ n }}</div>
  </div>
</template>
