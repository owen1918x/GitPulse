import base from '@gitpulse/eslint-config/base';
import node from '@gitpulse/eslint-config/node';
import test from '@gitpulse/eslint-config/test';
import vue from '@gitpulse/eslint-config/vue';

export default base.append(...node, ...vue, ...test);
