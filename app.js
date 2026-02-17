'use strict'

const axios = require('axios');

// src: 移行元リポジトリのオーナー名とリポジトリ名
// dst: 移行先リポジトリのオーナー名とリポジトリ名
const repoCnf = {
    src: { owner: 'owner1', repName: 'transfer-from' },
    dst: { owner: 'owner2', repName: 'transfer-to' }
};

// ユーザ名とGitHub Personal Access Tokenのマッピング
// repoCnfに設定したownerのユーザ名をキーにして、対応するPersonal Access Tokenを値にしてください
const users = {
    'owner1': '',
    'owner2': '',
};

let milestoneNumber = {};

// コマンドライン引数(issue番号)があればそこからコピーする
const startIssueNumber = process.argv[2]
    ? parseInt(process.argv[2], 10)
    : 1;

console.log(`開始Issue番号: ${startIssueNumber}`);
const waitForRateLimitReset = async (err) => {

    const headers = err.response?.headers;
    if (!headers) return false;

    const remaining = headers['x-ratelimit-remaining'];
    const reset = headers['x-ratelimit-reset'];

    if (remaining === '0' && reset) {

        const now = Math.floor(Date.now() / 1000);
        const waitSec = reset - now + 5; 

        console.log(`Rate limit到達。${waitSec}秒待機します...`);

        await sleep(waitSec * 1000);

        return true;
    }

    // Secondary rate limit (短時間大量アクセス)
    if (err.response?.status === 403 || err.response?.status === 429) {
        console.log('300秒待機...');
        await sleep(300000);
        return true;
    }

    return false;
};

const github = (token) => axios.create({
    baseURL: 'https://api.github.com',
    headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'issue-transfer-script'
    }
});
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const cleanObject = (obj) => {
    return Object.fromEntries(
        Object.entries(obj).filter(([_, v]) => v !== null && v !== undefined)
    );
};
const safeApiCall = async (fn) => {

    while (true) {

        try {

            const res = await fn();
            return res;

        } catch (err) {

            const retry = await waitForRateLimitReset(err);

            if (!retry) {
                console.error('APIエラー:', err.response?.data || err.message);
                throw err;
            }

            console.log('再試行...');
        }
    }
};
const getAccessToken = (userName) =>
    users[userName];


const moveMilestones = async () => {

    const apiSrc = github(users[repoCnf.src.owner]);
    const apiDst = github(users[repoCnf.dst.owner]);

    const res = await apiSrc.get(
        `/repos/${repoCnf.src.owner}/${repoCnf.src.repName}/milestones`,
        { params: { state: 'all', per_page: 100 } }
    );

    for (const ms of res.data) {

        try {

        console.log('Milestone:', ms.title);

        const payload = {
            title: ms.title,
            state: ms.state,
            description: ms.description
        };

        if (ms.due_on) {
            payload.due_on = ms.due_on;
        }
        await apiDst.post(
            `/repos/${repoCnf.dst.owner}/${repoCnf.dst.repName}/milestones`,
            payload
        );

        } catch (err) {

            if (
                err.response?.status === 422 &&
                err.response?.data?.errors?.some(e => e.code === 'already_exists')
            ) {
                console.log(`マイストーン重複のためスキップ: ${ms.title}`);
            } else {
                throw err;
            }
        }

    }
};

const createMilestoneNumberMap = async () => {

    const api = github(users[repoCnf.dst.owner]);

    const res = await api.get(
        `/repos/${repoCnf.dst.owner}/${repoCnf.dst.repName}/milestones`,
        { params: { state: 'all', per_page: 100 } }
    );

    res.data.forEach(ms => {
        milestoneNumber[ms.title] = ms.number;
    });
};


const moveLabels = async () => {

    const apiSrc = github(users[repoCnf.src.owner]);
    const apiDst = github(users[repoCnf.dst.owner]);

    const res = await safeApiCall(() =>
        apiSrc.get(
            `/repos/${repoCnf.src.owner}/${repoCnf.src.repName}/labels`,
            { params: { per_page: 100 } }
        )
    );

    for (const label of res.data) {

        try {

            await safeApiCall(() =>
                apiDst.post(
                    `/repos/${repoCnf.dst.owner}/${repoCnf.dst.repName}/labels`,
                    cleanObject({
                        name: label.name,
                        color: label.color,
                        description: label.description
                    })
                )
            );
        } catch (err) {

            if (
                err.response?.status === 422 &&
                err.response?.data?.errors?.some(e => e.code === 'already_exists')
            ) {
                console.log(`Label重複のためスキップ: ${label.name}`);
            } else {
                throw err;
            }
        }

        await sleep(200);
    }
};


const moveIssues = async (page = 1) => {

    const apiSrc = github(users[repoCnf.src.owner]);

    const res = await apiSrc.get(
        `/repos/${repoCnf.src.owner}/${repoCnf.src.repName}/issues`,
        {
            params: {
                state: 'all',
                sort: 'created',
                direction: 'asc',
                page,
                per_page: 100
            }
        }
    );

    for (const issue of res.data) {

        if (issue.number < startIssueNumber) {
            continue;
        }
        await moveIssue(issue);
    }

    if (res.headers.link?.includes('rel="next"')) {
        await moveIssues(page + 1);
    }
};

const moveIssue = async (issue) => {

    const isPR = !!issue.pull_request;

    const apiDst = github(getAccessToken(issue.user.login));

    const newIssue = await safeApiCall(() =>
        apiDst.post(
            `/repos/${repoCnf.dst.owner}/${repoCnf.dst.repName}/issues`,
            {
                title: isPR
                    ? `${issue.title}(移行前はプルリクエスト)`
                    : issue.title,
                body: isPR
                    ? `元PR番号: #${issue.number}元URL: ${issue.html_url}
                ${issue.body || ''}`
                    : issue.body,
                labels: issue.labels.map(l => l.name),
                assignees: issue.assignees
                    .map(a => a.login)
                    .filter(u => users[u]),
                milestone: issue.milestone
                    ? milestoneNumber[issue.milestone.title]
                    : null
            }
        )
    );

    // state維持
    if (issue.state === 'closed') {
        await safeApiCall(() =>
            apiDst.patch(
                `/repos/${repoCnf.dst.owner}/${repoCnf.dst.repName}/issues/${newIssue.data.number}`,
                { state: 'closed' }
            )
        );
    }

    // コメント移行
    if (issue.comments > 0) {

        const comments = await safeApiCall(() =>
            axios.get(issue.comments_url, {
                headers: apiDst.defaults.headers
            })
        );

        for (const cmt of comments.data) {

            const cmtApi = github(getAccessToken(cmt.user.login));

            await safeApiCall(() =>
                cmtApi.post(
                    `/repos/${repoCnf.dst.owner}/${repoCnf.dst.repName}/issues/${newIssue.data.number}/comments`,
                    {
                        body: `${cmt.body}`
                    }
                )
            );

            await sleep(350);
        }
    }

    console.log(`完了 #${issue.number}`);
};

(async () => {
    try {

        // 初回実行時のみマイルストーンとラベルをコピー
        // リトライ実行時はこれらは不要になる想定
        if (startIssueNumber == 1) {

            console.log('Milestones移動');
            await moveMilestones();

            console.log('Labels移動');
            await moveLabels();

            console.log('Milestone番号取得');
            await createMilestoneNumberMap();
        }

        console.log('Issues移動');
        await moveIssues();

        console.log('完了');
    } catch (err) {
        console.error(err.response?.data || err);
    }
})();
