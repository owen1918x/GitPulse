<script setup lang="ts">
import StatisticsView from '@/views/dashboard/components/StatisticsView.vue';
import AnalysisBreakdown from './components/AnalysisBreakdown.vue';
import ProjectContribution from './components/ProjectContribution.vue';
</script>

<template>
  <StatisticsView analysis>
    <AnalysisBreakdown /><template #detail>
      <ProjectContribution />
    </template>
  </StatisticsView>
</template>
