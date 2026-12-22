<script setup>
import { computed } from 'vue';
import { GAMES } from '../../../shared/engine.js';

const props = defineProps({
  gameCode: String,
  nums: { type: Array, default: () => [] },
  hits: { type: Array, default: null },   // boolean[]，按 nums 顺序；null = 不区分命中
  selectable: Boolean,
  tight: Boolean,
  which: { type: String, default: 'front' } // front / back
});

const cfg = computed(() => {
  const g = GAMES[props.gameCode];
  if (!g) return { cls: 'digit' };
  return props.which === 'back' ? (g.back || { cls: 'digit' }) : g.front;
});

const emit = defineEmits(['pick']);
const isHit = i => props.hits ? !!props.hits[i] : null;
</script>

<template>
  <div class="balls" :class="{ tight }">
    <div
      v-for="(n, i) in nums" :key="i"
      class="ball" :class="[
        cfg.cls,
        hits ? (isHit(i) ? 'show hit' : 'show miss') : '',
        selectable ? '' : 'show'
      ]"
      :title="hits ? (isHit(i) ? '中选' : '未中') : ''"
      @click="selectable && emit('pick', n)"
    >{{ n }}</div>
  </div>
</template>
