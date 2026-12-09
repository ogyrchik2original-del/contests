'use strict';
/* ================= данные по умолчанию ================= */
const DEFAULT_PREFIX = `#include <bits/stdc++.h>
using namespace std;
#define int long long
#define sz(x) ((int)(x).size())
#define mp make_pair
#define all(x) (x).begin(), (x).end()
#define pb push_back
#define pf push_front
#define ff first
#define ss second
#define UNIQ(x) (x).erase(unique(all(x)), (x).end())
#define FOR(i, a, b) for (int i=a; i<b; i++)
using vi=vector<int>;
using vpii=vector<pair<int, int>>;
using pii=pair<int, int>;
using vvi=vector<vector<int>>;
using vb=vector<bool>;
using vvpii=vector<vector<pair<int, int>>>;
const int INF=2e18;
const double eps=1e-9;
const double pi=acos(-1.0);
string alh="abcdefghijklmnopqrstuvwxyz";
string ALH="ABCDEFGHIJKLMNOPQRSTUVWXYZ";
`;
const MAIN_TEMPLATE = `signed main() {
    ios_base::sync_with_stdio(false); cin.tie(nullptr); cout.tie(nullptr);
    \u0001
    return 0;
}
`;
const CARET = '\u0001';

/* Библиотека структур (проверенные версии, нумерация вершин 1..n, отрезки [l, r]) */
const LIB = [
{name:'DSU', desc:'система непересекающихся множеств', code:`struct DSU {
    vi parent, cnt;
    DSU(int n) {
        cnt.assign(n, 1);
        parent.resize(n);
        iota(all(parent), 0);
    }
    int find(int x) {
        if(parent[x]==x) return x;
        return parent[x]=find(parent[x]);
    }
    bool unite(int a, int b) {
        int u=find(a), v=find(b);
        if(u==v) return false;
        if(cnt[u]<cnt[v]) {
            cnt[v]+=cnt[u];
            parent[u]=v;
        } else {
            cnt[u]+=cnt[v];
            parent[v]=u;
        }
        return true;
    }
    bool same(int a, int b) {
        return (find(a)==find(b));
    }
};
`},
{name:'FENWICK', desc:'дерево Фенвика, индексы 1..n', code:`struct FENWICK {
    vi t;
    int n_;
    FENWICK (int n) {
        t.assign(n+1, 0);
        n_=n;
    }
    void add(int i, int x) {
        for(; i<=n_; i+=i&-i) t[i]+=x;
    }
    int prefix(int i) {
        int s=0;
        for(; i>0; i-=i&-i) s+=t[i];
        return s;
    }
    int sum(int l, int r) {
        return prefix(r)-prefix(l-1);
    }
};
`},
{name:'SEGMENT_TREE', desc:'дерево отрезков (сумма), отрезки [l, r]', code:`struct SEGMENT_TREE {
    int n;
    vi tree;
    SEGMENT_TREE (int n_) {
        n=n_;
        tree.assign(4*n, 0);
    }
    void build(vi& a, int v, int l, int r) {
        if(l==r) tree[v]=a[l];
        else {
            int mid=(l+r)/2;
            build(a, 2*v, l, mid);
            build(a, 2*v+1, mid+1, r);
            tree[v]=tree[2*v]+tree[2*v+1];
        }
    }
    void update(int v, int l, int r, int pos, int val) {
        if(l==r) tree[v]=val;
        else {
            int mid=(l+r)/2;
            if(pos<=mid) {
                update(2*v, l, mid, pos, val);
            } else {
                update(2*v+1, mid+1, r, pos, val);
            }
            tree[v]=tree[2*v]+tree[2*v+1];
        }
    }
    int query(int v, int l, int r, int ql, int qr) {
        if(ql>r || qr<l) return 0;
        else if(ql<=l && qr>=r) return tree[v];
        else {
            int mid=(l+r)/2;
            return query(2*v, l, mid, ql, qr)+query(2*v+1, mid+1, r, ql, qr);
        }
    }
};
`},
{name:'LAZY_SEGMENT_TREE', desc:'ленивое дерево: прибавление на отрезке, сумма', code:`struct LAZY_SEGMENT_TREE {
    int n;
    vi tree, lazy;
    LAZY_SEGMENT_TREE (int n_) {
        n=n_;
        tree.assign(4*n, 0);
        lazy.assign(4*n, 0);
    }
    void push(int v, int l, int r) {
        if(lazy[v]==0 || l==r) return;
        int mid=(l+r)/2;
        tree[2*v]+=lazy[v]*(mid-l+1);
        lazy[2*v]+=lazy[v];
        tree[2*v+1]+=lazy[v]*(r-mid);
        lazy[2*v+1]+=lazy[v];
        lazy[v]=0;
    }
    void build(vi& a, int v, int l, int r) {
        if(l==r) tree[v]=a[l];
        else {
            int mid=(l+r)/2;
            build(a, 2*v, l, mid);
            build(a, 2*v+1, mid+1, r);
            tree[v]=tree[2*v]+tree[2*v+1];
        }
    }
    void update(int v, int l, int r, int ql, int qr, int val) {
        if(qr<l || ql>r) return;
        else if (qr>=r && ql<=l) {
            tree[v]+=val*(r-l+1);
            lazy[v]+=val;
            return;
        } else {
            push(v, l, r);
            int mid=(l+r)/2;
            update(2*v, l, mid, ql, qr, val);
            update(2*v+1, mid+1, r, ql, qr, val);
            tree[v]=tree[2*v]+tree[2*v+1];
        }
    }
    int query(int v, int l, int r, int ql, int qr) {
        if(ql>r || qr<l) return 0;
        else if(ql<=l && qr>=r) return tree[v];
        else {
            push(v, l, r);
            int mid=(l+r)/2;
            return query(2*v, l, mid, ql, qr)+query(2*v+1, mid+1, r, ql, qr);
        }
    }
};
`},
{name:'BFS', desc:'поиск в ширину, вершины 1..n, неориентированный', code:`struct BFS {
    int n;
    vvi G;
    vi dist, par;
    BFS(int n_) {
        n=n_;
        G.resize(n+1);
    }
    void add_edge(int u, int v) {
        G[u].pb(v); G[v].pb(u);
    }
    void run(int s) {
        dist.assign(n+1, INF);
        par.assign(n+1, -1);
        deque<int> q{s}; par[s]=-1; dist[s]=0;
        while(!q.empty()) {
            int curr=q.front();
            q.pop_front();
            FOR(i, 0, sz(G[curr])) {
                int v=G[curr][i];
                if(dist[v]==INF) {
                    dist[v]=dist[curr]+1;
                    par[v]=curr;
                    q.pb(v);
                }
            }
        }
    }
    vi path(int t) {
        vi ans{};
        while(t!=-1) {
            if(dist[t]==INF) return {};
            ans.pb(t);
            t=par[t];
        }
        reverse(all(ans));
        return ans;
    }
};
`},
{name:'DFS', desc:'поиск в глубину: tin, tout, order; ориентированный', code:`struct DFS {
    int n, timer=0;
    vvi G;
    vi color, tin, tout, par, order;
    DFS (int n_) {
        n=n_;
        G.resize(n+1);
        color.assign(n+1, 0);
        tin.resize(n+1);
        tout.resize(n+1);
        par.assign(n+1, -1);
    }
    void add_edge(int u, int v) {
        G[u].pb(v);
    }
    void dfs(int v) {
        tin[v]=timer++;
        color[v]=1;
        FOR (i, 0, sz(G[v])) {
            int u=G[v][i];
            if(color[u]==0) {
                par[u]=v;
                dfs(u);
            }
        }
        color[v]=2;
        tout[v]=timer++;
        order.pb(v);
    }
    void run() {
        FOR (i, 1, n+1) {
            if(color[i]==0) {
                dfs(i);
            }
        }
    }
};
`},
{name:'DIJKSTRA_ALGORITHM', desc:'Дейкстра на set, вершины 1..n', code:`struct DIJKSTRA_ALGORITHM {
    int n;
    vvpii G;
    vi dist, par;
    DIJKSTRA_ALGORITHM (int n_) {
        n=n_;
        G.resize(n+1);
    }
    void add_edge(int u, int v, int w) {
        G[u].pb({v, w});
        G[v].pb({u, w});
    }
    void run(int s) {
        dist.assign(n+1, INF);
        par.assign(n+1, -1);
        set<pii> st;
        st.insert({0, s});
        dist[s]=0;
        while(!st.empty()) {
            auto [d, v]=*st.begin();
            st.erase(st.begin());
            FOR(i, 0, sz(G[v])) {
                int u=G[v][i].ff, w=G[v][i].ss;
                if(dist[v]+w<dist[u]) {
                    st.erase({dist[u], u});
                    dist[u]=dist[v]+w;
                    par[u]=v;
                    st.insert({dist[u], u});
                }
            }
        }
    }
    vi path(int t) {
        if(dist[t]==INF) return {};
        vi order;
        while(t!=-1) {
            order.pb(t);
            t=par[t];
        }
        reverse(all(order));
        return order;
    }
};
`},
{name:'ZERO_K_BFS', desc:'0-k BFS на корзинах, веса 0..k', code:`struct ZERO_K_BFS {
    int n, k;
    vvpii G;
    vi dist, par;
    ZERO_K_BFS (int n_, int k_) {
        n=n_; k=k_;
        G.resize(n+1);
    }
    void add_edge(int u, int v, int w) {
        G[u].pb({v, w});
        G[v].pb({u, w});
    }
    void run(int s) {
        dist.assign(n+1, INF);
        par.assign(n+1, -1);
        vvi b(n*k+1);
        dist[s]=0;
        b[0].pb(s);
        FOR(d, 0, n*k+1) {
            FOR(i, 0, sz(b[d])) {
                int v=b[d][i];
                if(dist[v]!=d) continue;
                FOR(j, 0, sz(G[v])){
                    int u=G[v][j].ff, w=G[v][j].ss;
                    if(d+w<dist[u]){
                        dist[u]=d+w;
                        par[u]=v;
                        b[d+w].pb(u);
                    }
                }
            }
        }
    }
    vi path(int t) {
        if(dist[t]==INF) return {};
        vi order;
        while(t!=-1) {
            order.pb(t);
            t=par[t];
        }
        reverse(all(order));
        return order;
    }
};
`},
{name:'SCC', desc:'компоненты сильной связности (Косарайю), вершины 1..n, сжатие графа', code:`struct SCC {
    int n, cnt=0;
    vvi G, Gr;
    vi order, comp;
    vb used;
    SCC (int n_) {
        n=n_;
        G.resize(n+1);
        Gr.resize(n+1);
        comp.assign(n+1, -1);
        used.assign(n+1, 0);
    }
    void add_edge(int u, int v) {
        G[u].pb(v);
        Gr[v].pb(u);
    }
    void dfs1(int v) {
        used[v]=true;
        for(int u:G[v]) {
            if(!used[u]) {
                dfs1(u);
            }
        }
        order.pb(v);
    }
    void dfs2(int u, int c) {
        comp[u]=c;
        for(int v:Gr[u]) {
            if(comp[v]==-1) {
                dfs2(v, c);
            }
        }
    }
    void build() {
        FOR(i, 1, n+1) {
            if(!used[i]) dfs1(i);
        }
        for(int i=n-1; i>=0; i--) {
            if(comp[order[i]]==-1) dfs2(order[i], cnt++);
        }
    }
    vvi compression() {
        vvi new_Graph(cnt);
        FOR(v, 1, n+1) {
            for(int u:G[v]) {
                if(comp[v]!=comp[u]) {
                    new_Graph[comp[v]].pb(comp[u]);
                }
            }
        }
        return new_Graph;
    }
};
`}
];

/* Сниппеты и слова для автодополнения. \u0001 — куда поставить курсор. */
const SNIPS = [
 {name:'FOR', text:'FOR(i, 0, '+CARET+') {\n    \n}'},
 {name:'fastio', text:'ios_base::sync_with_stdio(false); cin.tie(nullptr); cout.tie(nullptr);'},
 {name:'main', text:'signed main() {\n    ios_base::sync_with_stdio(false); cin.tie(nullptr); cout.tie(nullptr);\n    '+CARET+'\n    return 0;\n}'},
 {name:'solve', text:'void solve() {\n    '+CARET+'\n}'},
 {name:'cinn', text:'int n;\ncin >> n;\nvi a(n);\nFOR(i, 0, n) cin >> a[i];'},
 {name:'sortall', text:'sort(all('+CARET+'));'},
 {name:'priority', text:'priority_queue<pii, vector<pii>, greater<pii>> pq;'},
 {name:'testcases', text:'int t;\ncin >> t;\nwhile(t--) {\n    '+CARET+'\n}'},
 {name:'lambda', text:'auto f = [&](int x) {\n    '+CARET+'\n};'},
 {name:'graph', text:'int n, m;\ncin >> n >> m;\nvvi G(n+1);\nFOR(i, 0, m) {\n    int u, v;\n    cin >> u >> v;\n    G[u].pb(v); G[v].pb(u);\n}'}
];
const WORDS = ['FOR','sz','all','pb','pf','ff','ss','mp','UNIQ','vi','vpii','pii','vvi','vb','vvpii','INF','eps','pi','alh','ALH',
 'int','signed','main','return','const','auto','struct','void','bool','string','double','char','if','else','for','while','break','continue','true','false',
 'cin','cout','endl','vector','set','map','multiset','unordered_map','queue','deque','stack','priority_queue','pair','tuple','sort','reverse','iota','unique',
 'lower_bound','upper_bound','min','max','swap','abs','sqrt','gcd','accumulate','fill','memset','emplace_back','begin','end','size','empty','front','back',
 'pop_back','pop_front','insert','erase','find','count','greater','less','nullptr','using','namespace','static_cast','ios_base','sync_with_stdio','tie',
 'getline','stoi','to_string','min_element','max_element','next_permutation','binary_search','assign','resize','clear','substr','push_back','first','second'];
LIB.forEach(l=>WORDS.push(l.name));


/* ===== Python ===== */
const PY_TEMPLATE = `import sys
input = sys.stdin.readline

def main():
    ${CARET}

main()
`;
const PY_SNIPS = [
 {name:'main', text:'def main():\n    '+CARET+'\n\nmain()'},
 {name:'inp', text:'n = int(input())'},
 {name:'arr', text:'a = list(map(int, input().split()))'},
 {name:'forr', text:'for i in range('+CARET+'):\n    '},
 {name:'def', text:'def '+CARET+'():\n    '},
 {name:'fastio', text:'import sys\ninput = sys.stdin.readline'}
];
const PY_WORDS = ['and','as','break','class','continue','def','elif','else','except','False','for','from','if','import','in','is','lambda','None','not','or','pass','raise','return','True','try','while','with',
 'print','input','range','len','int','str','float','list','dict','set','tuple','sorted','sum','min','max','abs','map','enumerate','zip','reversed','append','extend','pop','split','join','strip','sys','stdin','readline','read','defaultdict','deque','heapq','heappush','heappop','bisect','math','sqrt','gcd'];
