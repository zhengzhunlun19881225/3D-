// SPDX-License-Identifier: GPL-3.0-only
// Adapted from https://github.com/OpenThree/3dgs-weather; see licenses/3dgs-weather.
import * as THREE from 'three';
const STREAK_MIN_SCALE = .12;
export const createDropMaterial = (progress, fallDir)=>{
    const material = new THREE.MeshBasicMaterial({
        transparent: true,
        toneMapped: false,
        depthWrite: false,
        side: THREE.DoubleSide
    });
    material.customProgramCacheKey = ()=>'faraz-rain-drops-foreshorten';
    material.onBeforeCompile = (shader)=>{
        shader.uniforms.uRainProgress = progress;
        shader.uniforms.uFallDir = fallDir;
        shader.uniforms.uStreakMin = {
            value: STREAK_MIN_SCALE
        };
        shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vRainUv;\nvarying float vStreakScale;\nuniform vec3 uFallDir;\nuniform float uStreakMin;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvRainUv = uv;').replace('#include <project_vertex>', `
				#include <project_vertex>
				vec3 rainWorldPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
				vec3 viewDir = normalize( cameraPosition - rainWorldPos );
				vec3 fallDir = normalize( uFallDir );
				// 视线与下落方向平行 → 0（应看成点）；垂直 → 1（全长雨丝）。
				vStreakScale = max( length( cross( viewDir, fallDir ) ), uStreakMin );
				`);
        shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `
				#include <common>
				uniform float uRainProgress;
				varying vec2 vRainUv;
				varying float vStreakScale;

				float sdUnevenCapsule( vec2 p, float r1, float r2, float h ) {
					p.x = abs( p.x );
					float b = ( r1 - r2 ) / h;
					float a = sqrt( 1.0 - b * b );
					float k = dot( p, vec2( -b, a ) );
					if ( k < 0.0 ) return length( p ) - r1;
					if ( k > a * h ) return length( p - vec2( 0.0, h ) ) - r2;
					return dot( p, vec2( a, b ) ) - r1;
				}
			`).replace('#include <color_fragment>', `
				#include <color_fragment>
				vec2 coord = ( vRainUv - 0.5 ) * 10.0;
				// 端视时拉大纵向 UV，固定高度胶囊在画面上缩成点。
				coord.y /= vStreakScale;
				float dropletDistance = sdUnevenCapsule( coord, 0.05, 0.0, 2.0 );
				dropletDistance = 1.0 - smoothstep( 0.0, 0.05, dropletDistance );
				float rainProgress = clamp( smoothstep( 0.0, 0.5, uRainProgress ), 0.0, 1.0 );
				diffuseColor.a = dropletDistance * 0.42 * rainProgress;
			`);
    };
    return material;
};
