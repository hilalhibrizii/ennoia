use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet, VecDeque};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LayoutNodeInput {
    pub key: String,
    pub x: f64,
    pub y: f64,
    #[serde(default)]
    pub pinned: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LayoutEdgeInput {
    pub source: String,
    pub target: String,
    #[serde(default)]
    pub direction: String,
    #[serde(default)]
    pub is_explicit: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NodePosition {
    pub key: String,
    pub x: f64,
    pub y: f64,
    pub degree: usize,
    pub component: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GraphLayoutResult {
    pub positions: Vec<NodePosition>,
    pub component_count: usize,
    pub hub_key: Option<String>,
}

/// Computes a multi-iteration force-directed graph layout in native Rust
/// (Coulomb repulsion + Hooke spring attraction + gentle centering gravity + simulated annealing),
/// along with connected-component IDs and node degrees.
pub fn compute_force_layout(
    nodes: &[LayoutNodeInput],
    edges: &[LayoutEdgeInput],
    iterations: usize,
) -> GraphLayoutResult {
    let n = nodes.len();
    if n == 0 {
        return GraphLayoutResult {
            positions: Vec::new(),
            component_count: 0,
            hub_key: None,
        };
    }

    let key_to_idx: HashMap<&str, usize> = nodes
        .iter()
        .enumerate()
        .map(|(i, nd)| (nd.key.as_str(), i))
        .collect();

    let mut xs: Vec<f64> = Vec::with_capacity(n);
    let mut ys: Vec<f64> = Vec::with_capacity(n);
    let mut vxs = vec![0.0_f64; n];
    let mut vys = vec![0.0_f64; n];

    // Initialize deterministic phyllotaxis spiral if coordinates are near (0, 0) or duplicate
    let golden_angle = std::f64::consts::PI * (3.0 - 5.0_f64.sqrt());
    for (i, nd) in nodes.iter().enumerate() {
        if nd.pinned || (nd.x.abs() > 1e-3 || nd.y.abs() > 1e-3) {
            xs.push(nd.x);
            ys.push(nd.y);
        } else {
            let r = 65.0 * ((i + 1) as f64).sqrt();
            let theta = (i as f64) * golden_angle;
            xs.push(r * theta.cos());
            ys.push(r * theta.sin());
        }
    }

    let mut adj: Vec<Vec<usize>> = vec![Vec::new(); n];
    let mut edge_pairs: Vec<(usize, usize, bool)> = Vec::with_capacity(edges.len());
    for e in edges {
        if let (Some(&u), Some(&v)) = (key_to_idx.get(e.source.as_str()), key_to_idx.get(e.target.as_str())) {
            if u != v {
                adj[u].push(v);
                adj[v].push(u);
                edge_pairs.push((u, v, e.is_explicit));
            }
        }
    }

    let degrees: Vec<usize> = adj.iter().map(Vec::len).collect();
    let (components, component_count) = connected_components(&adj);

    let steps = iterations.clamp(1, 400);
    let repulsion = 9200.0_f64;
    let spring_len = 165.0_f64;
    let spring_k = 0.045_f64;
    let gravity = 0.0085_f64;
    let cutoff2 = 560.0_f64 * 560.0_f64;
    let mut alpha = 0.92_f64;

    if n > 1 {
        for _step in 0..steps {
            // Pairwise repulsion
            for i in 0..n {
                for j in (i + 1)..n {
                    let mut dx = xs[j] - xs[i];
                    let mut dy = ys[j] - ys[i];
                    let mut d2 = dx * dx + dy * dy;
                    if d2 < 4.0 {
                        // Deterministic jitter instead of RNG so layouts are reproducible
                        let angle = ((i * 31 + j * 17) as f64) * 0.618;
                        dx = 2.0 * angle.cos();
                        dy = 2.0 * angle.sin();
                        d2 = dx * dx + dy * dy + 1.0;
                    }
                    if d2 > cutoff2 {
                        continue;
                    }
                    let d = d2.sqrt();
                    let f = ((repulsion / d2) * alpha) / d;
                    let fx = dx * f;
                    let fy = dy * f;
                    if !nodes[i].pinned {
                        vxs[i] -= fx;
                        vys[i] -= fy;
                    }
                    if !nodes[j].pinned {
                        vxs[j] += fx;
                        vys[j] += fy;
                    }
                }
            }

            // Edge springs
            for &(u, v, explicit) in &edge_pairs {
                let dx = xs[v] - xs[u];
                let dy = ys[v] - ys[u];
                let d = dx.hypot(dy).max(1.0);
                let target_len = if explicit { spring_len } else { spring_len * 1.15 };
                let f = ((d - target_len) * spring_k * alpha) / d;
                let fx = dx * f;
                let fy = dy * f;
                if !nodes[u].pinned {
                    vxs[u] += fx;
                    vys[u] += fy;
                }
                if !nodes[v].pinned {
                    vxs[v] -= fx;
                    vys[v] -= fy;
                }
            }

            // Centering gravity + velocity integration with damping & speed cap
            for i in 0..n {
                if nodes[i].pinned {
                    vxs[i] = 0.0;
                    vys[i] = 0.0;
                    continue;
                }
                vxs[i] = (vxs[i] - xs[i] * gravity * alpha) * 0.78;
                vys[i] = (vys[i] - ys[i] * gravity * alpha) * 0.78;
                let speed = vxs[i].hypot(vys[i]);
                if speed > 28.0 {
                    let scale = 28.0 / speed;
                    vxs[i] *= scale;
                    vys[i] *= scale;
                }
                xs[i] += vxs[i];
                ys[i] += vys[i];
            }

            alpha *= 0.972;
            if alpha < 0.005 {
                break;
            }
        }
    }

    let hub_key = degrees
        .iter()
        .enumerate()
        .filter(|(_, &deg)| deg > 0)
        .max_by_key(|(_, &deg)| deg)
        .map(|(idx, _)| nodes[idx].key.clone());

    let positions = nodes
        .iter()
        .enumerate()
        .map(|(i, nd)| NodePosition {
            key: nd.key.clone(),
            x: (xs[i] * 100.0).round() / 100.0,
            y: (ys[i] * 100.0).round() / 100.0,
            degree: degrees[i],
            component: components[i],
        })
        .collect();

    GraphLayoutResult {
        positions,
        component_count,
        hub_key,
    }
}

/// Cycle-safe hierarchical DAG / grid flow layout (`"lr"`, `"tb"`, or `"grid"`) in native Rust.
pub fn compute_flow_layout(
    keys: &[String],
    edges: &[LayoutEdgeInput],
    kind: &str,
) -> GraphLayoutResult {
    let n = keys.len();
    if n == 0 {
        return GraphLayoutResult {
            positions: Vec::new(),
            component_count: 0,
            hub_key: None,
        };
    }

    let key_to_idx: HashMap<&str, usize> = keys
        .iter()
        .enumerate()
        .map(|(i, k)| (k.as_str(), i))
        .collect();

    let mut undirected: Vec<Vec<usize>> = vec![Vec::new(); n];
    let mut out_adj: Vec<Vec<usize>> = vec![Vec::new(); n];
    let mut in_deg: Vec<usize> = vec![0; n];

    for e in edges {
        if let (Some(&u), Some(&v)) = (key_to_idx.get(e.source.as_str()), key_to_idx.get(e.target.as_str())) {
            if u == v {
                continue;
            }
            undirected[u].push(v);
            undirected[v].push(u);
            if e.direction != "none" && e.direction != "both" {
                out_adj[u].push(v);
                in_deg[v] += 1;
            }
        }
    }

    let degrees: Vec<usize> = undirected.iter().map(Vec::len).collect();
    let (components, component_count) = connected_components(&undirected);
    let hub_key = degrees
        .iter()
        .enumerate()
        .filter(|(_, &deg)| deg > 0)
        .max_by_key(|(_, &deg)| deg)
        .map(|(idx, _)| keys[idx].clone());

    if kind == "grid" {
        let cols = (n as f64).sqrt().ceil().max(1.0) as usize;
        let gap_x = 270.0;
        let gap_y = 165.0;
        let rows = (n + cols - 1) / cols;
        let off_x = ((cols.saturating_sub(1)) as f64 * gap_x) / 2.0;
        let off_y = ((rows.saturating_sub(1)) as f64 * gap_y) / 2.0;
        let positions = keys
            .iter()
            .enumerate()
            .map(|(i, k)| {
                let c = i % cols;
                let r = i / cols;
                NodePosition {
                    key: k.clone(),
                    x: c as f64 * gap_x - off_x,
                    y: r as f64 * gap_y - off_y,
                    degree: degrees[i],
                    component: components[i],
                }
            })
            .collect();
        return GraphLayoutResult {
            positions,
            component_count,
            hub_key,
        };
    }

    // Kahn-style cycle-safe topological layering
    let mut layer = vec![0usize; n];
    let mut visited = vec![false; n];
    let mut q: VecDeque<usize> = VecDeque::new();
    for (i, &deg) in in_deg.iter().enumerate() {
        if deg == 0 {
            q.push_back(i);
        }
    }
    if q.is_empty() {
        q.push_back(0);
    }

    let mut rem_in = in_deg.clone();
    let mut assigned_count = 0;
    while assigned_count < n {
        if q.is_empty() {
            // Break cycles deterministically by picking the unvisited node with smallest remaining in-degree
            if let Some((next_idx, _)) = rem_in
                .iter()
                .enumerate()
                .filter(|(idx, _)| !visited[*idx])
                .min_by_key(|(_, &d)| d)
            {
                q.push_back(next_idx);
            } else {
                break;
            }
        }
        while let Some(u) = q.pop_front() {
            if visited[u] {
                continue;
            }
            visited[u] = true;
            assigned_count += 1;
            for &v in &out_adj[u] {
                if !visited[v] {
                    layer[v] = layer[v].max(layer[u] + 1);
                    rem_in[v] = rem_in[v].saturating_sub(1);
                    if rem_in[v] == 0 {
                        q.push_back(v);
                    }
                }
            }
        }
    }

    let max_layer = layer.iter().copied().max().unwrap_or(0);
    let mut buckets: Vec<Vec<usize>> = vec![Vec::new(); max_layer + 1];
    for (i, &lv) in layer.iter().enumerate() {
        buckets[lv].push(i);
    }

    let step_primary = if kind == "tb" { 175.0 } else { 295.0 };
    let step_secondary = if kind == "tb" { 275.0 } else { 155.0 };
    let primary_offset = (max_layer as f64 * step_primary) / 2.0;

    let mut coords = vec![(0.0_f64, 0.0_f64); n];
    for (lv, group) in buckets.iter().enumerate() {
        let p_coord = lv as f64 * step_primary - primary_offset;
        let sec_off = (group.len().saturating_sub(1) as f64 * step_secondary) / 2.0;
        for (rank, &idx) in group.iter().enumerate() {
            let s_coord = rank as f64 * step_secondary - sec_off;
            coords[idx] = if kind == "tb" {
                (s_coord, p_coord)
            } else {
                (p_coord, s_coord)
            };
        }
    }

    let positions = keys
        .iter()
        .enumerate()
        .map(|(i, k)| NodePosition {
            key: k.clone(),
            x: coords[i].0,
            y: coords[i].1,
            degree: degrees[i],
            component: components[i],
        })
        .collect();

    GraphLayoutResult {
        positions,
        component_count,
        hub_key,
    }
}

fn connected_components(adj: &[Vec<usize>]) -> (Vec<usize>, usize) {
    let n = adj.len();
    let mut comp = vec![usize::MAX; n];
    let mut cid = 0;
    let mut seen: HashSet<usize> = HashSet::with_capacity(n);
    for start in 0..n {
        if comp[start] != usize::MAX {
            continue;
        }
        let mut q = VecDeque::new();
        q.push_back(start);
        seen.insert(start);
        comp[start] = cid;
        while let Some(u) = q.pop_front() {
            for &v in &adj[u] {
                if comp[v] == usize::MAX {
                    comp[v] = cid;
                    q.push_back(v);
                }
            }
        }
        cid += 1;
    }
    (comp, cid)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn force_and_flow_layouts_handle_cycles_and_pinned_nodes() {
        let nodes = vec![
            LayoutNodeInput { key: "page:a".into(), x: 10.0, y: 20.0, pinned: true },
            LayoutNodeInput { key: "page:b".into(), x: 0.0, y: 0.0, pinned: false },
            LayoutNodeInput { key: "page:c".into(), x: 0.0, y: 0.0, pinned: false },
        ];
        let edges = vec![
            LayoutEdgeInput { source: "page:a".into(), target: "page:b".into(), direction: "forward".into(), is_explicit: true },
            LayoutEdgeInput { source: "page:b".into(), target: "page:c".into(), direction: "forward".into(), is_explicit: true },
            LayoutEdgeInput { source: "page:c".into(), target: "page:b".into(), direction: "forward".into(), is_explicit: true },
        ];

        let force = compute_force_layout(&nodes, &edges, 120);
        assert_eq!(force.positions.len(), 3);
        assert_eq!(force.component_count, 1);
        // Pinned node stays fixed
        let pa = force.positions.iter().find(|p| p.key == "page:a").unwrap();
        assert!((pa.x - 10.0).abs() < 1e-6 && (pa.y - 20.0).abs() < 1e-6);

        let keys: Vec<String> = nodes.iter().map(|n| n.key.clone()).collect();
        let flow = compute_flow_layout(&keys, &edges, "lr");
        assert_eq!(flow.positions.len(), 3);
        let fa = flow.positions.iter().find(|p| p.key == "page:a").unwrap();
        let fb = flow.positions.iter().find(|p| p.key == "page:b").unwrap();
        assert!(fa.x < fb.x);
    }
}
