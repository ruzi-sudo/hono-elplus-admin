<script setup lang="ts">
import { unref } from "vue";
import { useRouter } from "vue-router";

defineOptions({
  name: "Redirect"
});

const { currentRoute, replace } = useRouter();

const { params, query } = unref(currentRoute);
const { path } = params;

const redirectPath = Array.isArray(path) ? path.join("/") : path;

replace({
  path: "/" + redirectPath,
  query
});
</script>

<template>
  <div />
</template>
