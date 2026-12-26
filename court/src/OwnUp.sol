// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// ERC-792: the part of the Kleros court this contract calls.
interface IArbitrator {
    function createDispute(uint256 choices, bytes calldata extraData) external payable returns (uint256 disputeID);
    function arbitrationCost(bytes calldata extraData) external view returns (uint256 cost);
}

/// @title OwnUp: an app that pays when it is wrong, and can be sued when it says it wasn't.
/// @notice An app's agent locks a bond behind a promise. Someone it got wrong sends the recording and a small stake.
///  The agent admits the mistake (pays a bounty), rejects it, or stays silent (counts as admitting).
///  A rejection can be taken to Kleros. If the court sides with the person, the bond pays them back,
///  court fee included, and `live` turns false: the app must stop using the feature that was wrong.
/// @dev Hackathon prototype, not audited. No appeals: the first ruling is final. The court is trusted, the parties are not.
contract OwnUp {
    enum Status { None, Open, Rejected, InCourt, Closed }

    struct Promise {
        address payable agent;
        uint256 bounty;     // paid for a genuine mistake
        uint256 stake;      // sent with a report, returned unless the report fails
        uint256 bond;       // everything the agent has locked here
        uint256 locked;     // the part reserved for reports that are still open
        uint256 retiredAt;  // 0 while the agent stands behind the promise
        bool struck;        // a ruling went against the agent
        uint32 admitted;
        uint32 lost;
        uint32 won;
    }

    struct Report {
        uint256 promiseID;
        address payable reporter;
        uint256 stake;
        uint256 bounty;
        uint256 reserve;    // bounty plus the court fee, set aside from the bond when the report came in
        uint256 deadline;   // for the agent while Open, for the reporter while Rejected
        uint256 feePaid;
        Status status;
    }

    IArbitrator public immutable COURT;
    bytes public extraData;                 // court ID and number of jurors
    uint256 public immutable answerTime;    // seconds the agent has to answer a report
    uint256 public immutable courtTime;     // seconds the reporter has to go to court after a rejection

    Promise[] public promises;
    Report[] public reports;
    mapping(uint256 => uint256) public externalIDtoLocalID;             // court dispute to report, name used by Kleros tools
    mapping(uint256 => mapping(bytes32 => bool)) public seen;           // recordings already reported, per promise
    mapping(address => uint256) public owed;                            // payments a recipient could not receive

    // ERC-1497 events: how Kleros shows a case to jurors. The evidence group is the report ID.
    event MetaEvidence(uint256 indexed _metaEvidenceID, string _evidence);
    event Evidence(IArbitrator indexed _arbitrator, uint256 indexed _evidenceGroupID, address indexed _party, string _evidence);
    event Dispute(IArbitrator indexed _arbitrator, uint256 indexed _disputeID, uint256 _metaEvidenceID, uint256 _evidenceGroupID);
    event Ruling(IArbitrator indexed _arbitrator, uint256 indexed _disputeID, uint256 _ruling);

    event Reported(uint256 indexed reportID, uint256 indexed promiseID, address reporter, bytes32 recording);
    event Rejected(uint256 indexed reportID);
    event Paid(uint256 indexed reportID, address indexed to, uint256 amount);
    event Struck(uint256 indexed promiseID, uint256 indexed reportID);

    constructor(IArbitrator court, uint96 courtID, uint256 jurors, uint256 answerTime_, uint256 courtTime_) {
        require(jurors % 2 == 1, "Odd number of jurors");
        COURT = court;
        extraData = abi.encode(courtID, jurors);
        answerTime = answerTime_;
        courtTime = courtTime_;
    }

    // ---- the agent ----

    /// @param caseFile URI of the promise in plain words, with the question and ballot for jurors.
    function makePromise(string calldata caseFile, uint256 bounty, uint256 stake) external payable returns (uint256 id) {
        require(msg.value >= bounty + courtFee(), "Bond must cover one mistake and its court fee");
        id = promises.length;
        Promise storage p = promises.push();
        p.agent = payable(msg.sender);
        p.bounty = bounty;
        p.stake = stake;
        p.bond = msg.value;
        emit MetaEvidence(id, caseFile);
    }

    function topUp(uint256 id) external payable {
        require(!promises[id].struck && promises[id].retiredAt == 0, "Promise ended");
        promises[id].bond += msg.value;
    }

    /// Yes, we got it wrong. After the answer time anyone can call this: silence counts as admitting.
    function admit(uint256 reportID) external {
        Report storage r = reports[reportID];
        Promise storage p = promises[r.promiseID];
        require(r.status == Status.Open, "Not open");
        require(msg.sender == p.agent || block.timestamp > r.deadline, "Only the agent, until time runs out");
        p.admitted++;
        p.bond -= r.bounty;
        _close(p, r);
        _pay(reportID, r.reporter, r.bounty + r.stake);
    }

    function reject(uint256 reportID, string calldata reason) external {
        Report storage r = reports[reportID];
        require(r.status == Status.Open && msg.sender == promises[r.promiseID].agent, "Not yours to answer");
        require(block.timestamp <= r.deadline, "Too late: silence counted as admitting");
        r.status = Status.Rejected;
        r.deadline = block.timestamp + courtTime;
        emit Rejected(reportID);
        emit Evidence(COURT, reportID, msg.sender, reason);
    }

    /// Stop standing behind the promise. The app must switch off at once; reports are still taken for one answer time.
    function retire(uint256 id) external {
        Promise storage p = promises[id];
        require(msg.sender == p.agent && p.retiredAt == 0, "Not yours, or already retired");
        p.retiredAt = block.timestamp;
    }

    /// Take back what is not reserved, once the promise has ended.
    function withdrawBond(uint256 id) external {
        Promise storage p = promises[id];
        require(msg.sender == p.agent, "Not yours");
        require(p.struck || (p.retiredAt != 0 && block.timestamp > p.retiredAt + answerTime), "Still standing behind it");
        uint256 amount = p.bond - p.locked;
        p.bond = p.locked;
        _send(p.agent, amount);
    }

    // ---- the person it got wrong ----

    /// @param recording keccak256 of the raw recording, so nobody can be paid twice for the same file.
    /// @param evidence URI of the recording and what happened. Public forever: ask the person first.
    function report(uint256 promiseID, bytes32 recording, string calldata evidence) external payable returns (uint256 id) {
        Promise storage p = promises[promiseID];
        require(!p.struck && (p.retiredAt == 0 || block.timestamp <= p.retiredAt + answerTime), "Promise ended");
        require(msg.value == p.stake, "Wrong stake");
        require(!seen[promiseID][recording], "Already reported");
        uint256 reserve = p.bounty + courtFee();
        require(p.bond - p.locked >= reserve, "Bond is fully reserved");   // never take a report the bond can't pay for
        seen[promiseID][recording] = true;
        p.locked += reserve;
        id = reports.length;
        reports.push(Report(promiseID, payable(msg.sender), msg.value, p.bounty, reserve, block.timestamp + answerTime, 0, Status.Open));
        emit Reported(id, promiseID, msg.sender, recording);
        emit Evidence(COURT, id, msg.sender, evidence);
    }

    function goToCourt(uint256 reportID) external payable returns (uint256 disputeID) {
        Report storage r = reports[reportID];
        require(r.status == Status.Rejected && msg.sender == r.reporter, "Not yours, or not rejected");
        require(block.timestamp <= r.deadline, "Too late");
        require(msg.value == courtFee(), "Wrong court fee");
        r.status = Status.InCourt;
        r.feePaid = msg.value;
        disputeID = COURT.createDispute{value: msg.value}(2, extraData);
        externalIDtoLocalID[disputeID] = reportID;
        emit Dispute(COURT, disputeID, r.promiseID, reportID);
    }

    /// The rejection was not taken to court in time.
    function closeRejected(uint256 reportID) external {
        Report storage r = reports[reportID];
        Promise storage p = promises[r.promiseID];
        require(r.status == Status.Rejected && block.timestamp > r.deadline, "Not yet");
        _close(p, r);
        _pay(reportID, p.agent, r.stake);
    }

    function submitEvidence(uint256 reportID, string calldata evidence) external {
        Report storage r = reports[reportID];
        require(r.status != Status.Closed, "Closed");
        require(msg.sender == r.reporter || msg.sender == promises[r.promiseID].agent, "Not your case");   // strangers could bury it in noise
        emit Evidence(COURT, reportID, msg.sender, evidence);
    }

    // ---- the court ----

    /// @param ruling 1: the app was wrong. 2: the app was right. 0: the jurors did not decide.
    function rule(uint256 disputeID, uint256 ruling) external {
        require(msg.sender == address(COURT), "Only the court");
        uint256 reportID = externalIDtoLocalID[disputeID];
        Report storage r = reports[reportID];
        require(r.status == Status.InCourt, "Not in court");
        Promise storage p = promises[r.promiseID];
        emit Ruling(COURT, disputeID, ruling);
        if (ruling == 1) {
            uint256 cost = r.bounty + r.feePaid;
            if (cost > r.reserve) cost = r.reserve;     // only if the court raised its fee after the report
            p.lost++;
            p.struck = true;
            p.bond -= cost;
            _close(p, r);
            emit Struck(r.promiseID, reportID);
            _pay(reportID, r.reporter, cost + r.stake);
        } else if (ruling == 2) {
            p.won++;
            _close(p, r);
            _pay(reportID, p.agent, r.stake);
        } else {
            _close(p, r);
            _pay(reportID, r.reporter, r.stake);
        }
    }

    // ---- reading ----

    /// The app asks this before it uses the feature: promise standing, not struck, and enough bond to pay for a mistake.
    /// @dev Money reserved for open reports still counts, or anyone could switch the feature off by filing one.
    function live(uint256 id) external view returns (bool) {
        Promise storage p = promises[id];
        return !p.struck && p.retiredAt == 0 && p.bond >= p.bounty + courtFee();
    }

    function courtFee() public view returns (uint256) { return COURT.arbitrationCost(extraData); }
    function promiseCount() external view returns (uint256) { return promises.length; }
    function reportCount() external view returns (uint256) { return reports.length; }

    // ---- money ----

    function withdrawOwed() external {
        uint256 amount = owed[msg.sender];
        owed[msg.sender] = 0;
        (bool ok,) = msg.sender.call{value: amount}("");
        require(ok, "Transfer failed");
    }

    function _close(Promise storage p, Report storage r) private {
        r.status = Status.Closed;
        p.locked -= r.reserve;
    }

    function _pay(uint256 reportID, address payable to, uint256 amount) private {
        emit Paid(reportID, to, amount);
        _send(to, amount);
    }

    /// A recipient that refuses money must not be able to block a ruling, so it is kept for them instead.
    function _send(address payable to, uint256 amount) private {
        (bool ok,) = to.call{value: amount, gas: 30000}("");
        if (!ok) owed[to] += amount;
    }
}
